import Database from 'better-sqlite3';
import bcryptLib from 'bcryptjs';
const bcrypt = bcryptLib;
import { config } from './config.js';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { mkdirSync, existsSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

let db = null;

export function initDb() {
  const dbDir = join(__dirname, '..', 'data');
  if (!existsSync(dbDir)) {
    mkdirSync(dbDir, { recursive: true });
  }

  const dbPath = config.isProd
    ? config.dbPath
    : join(__dirname, '..', config.dbPath.replace('./', ''));

  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  createTables(db);
  seedDefaultData(db);

  console.log(`[DB] SQLite initialized at ${dbPath}`);
  return db;
}

function createTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sites (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT DEFAULT 'active',
      default_language TEXT DEFAULT 'en',
      created_at TEXT DEFAULT (datetime('now')),
      settings TEXT
    );

    CREATE TABLE IF NOT EXISTS domains (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      site_id TEXT NOT NULL REFERENCES sites(id),
      hostname TEXT NOT NULL,
      verified INTEGER DEFAULT 0,
      verified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS visitor_sessions (
      token TEXT PRIMARY KEY,
      site_id TEXT NOT NULL REFERENCES sites(id),
      language TEXT,
      current_page_url TEXT,
      current_page_title TEXT,
      referrer TEXT,
      utm_source TEXT,
      utm_medium TEXT,
      utm_campaign TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      last_active_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      site_id TEXT NOT NULL REFERENCES sites(id),
      session_token TEXT NOT NULL REFERENCES visitor_sessions(token),
      status TEXT DEFAULT 'active',
      assigned_agent_id INTEGER,
      trigger_source TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id),
      sender TEXT NOT NULL,
      content TEXT NOT NULL,
      message_type TEXT DEFAULT 'text',
      attachment_id TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      original_name TEXT,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      uploaded_by TEXT NOT NULL,
      r2_key TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS agents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT DEFAULT 'agent',
      status TEXT DEFAULT 'offline',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_drafts (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      question TEXT NOT NULL,
      detected_language TEXT,
      intent TEXT,
      rag_sources TEXT,
      draft_content TEXT,
      agent_action TEXT,
      agent_final_content TEXT,
      tokens_input INTEGER,
      tokens_output INTEGER,
      cost_usd REAL,
      processing_ms INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS quick_replies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      site_id TEXT NOT NULL REFERENCES sites(id),
      language TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ai_settings (
      id INTEGER PRIMARY KEY DEFAULT 1,
      enabled INTEGER DEFAULT 1,
      provider TEXT DEFAULT 'deepseek',
      model TEXT DEFAULT 'deepseek-chat',
      api_key TEXT,
      system_prompt TEXT DEFAULT '',
      temperature REAL DEFAULT 0.3,
      max_tokens INTEGER DEFAULT 1000,
      auto_trigger INTEGER DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_conversations_site ON conversations(site_id, status);
    CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_attachments_expires ON attachments(expires_at);
    CREATE INDEX IF NOT EXISTS idx_ai_drafts_conversation ON ai_drafts(conversation_id);
    CREATE INDEX IF NOT EXISTS idx_domains_hostname ON domains(hostname);
    CREATE INDEX IF NOT EXISTS idx_visitor_sessions_site ON visitor_sessions(site_id, last_active_at);
  `);
}

function seedDefaultData(db) {
  // Default site
  const existingSite = db.prepare('SELECT id FROM sites WHERE id = ?').get(config.site.id);
  if (!existingSite) {
    const settings = JSON.stringify({
      brandName: 'ANRANST',
      brandColor: '#2E7DD1',
      whatsappNumber: config.site.whatsappNumber,
      wechatId: config.site.wechatId,
      wechatQrPath: '/assets/wechat-qr/anranst-wechat-qr.png',
      trigger: config.trigger,
      i18n: {
        zh: {
          welcome: '需要帮助吗？选择一种方式联系我们：',
          onlineChat: '在线聊天',
          offlineNotice: '客服当前离线，请留言，我们会尽快回复您。',
          offlinePlaceholder: '请输入您的留言...',
          privacyNotice: '我们会保存您的消息和文件以提供更好的服务。您的信息不会用于其他用途。',
          inputPlaceholder: '输入消息...',
          sendButton: '发送',
          attachButton: '附件',
          aiAssistantLabel: 'AI 助手',
          minimizedLabel: '客服',
        },
        en: {
          welcome: 'Need help? Choose a way to contact us:',
          onlineChat: 'Online Chat',
          offlineNotice: 'Our team is currently offline. Please leave a message and we will get back to you soon.',
          offlinePlaceholder: 'Type your message...',
          privacyNotice: 'We save your messages and files to provide better service. Your data is not used for other purposes.',
          inputPlaceholder: 'Type a message...',
          sendButton: 'Send',
          attachButton: 'Attach',
          aiAssistantLabel: 'AI Assistant',
          minimizedLabel: 'Support',
        },
        ru: {
          welcome: 'Нужна помощь? Выберите способ связи:',
          onlineChat: 'Онлайн-чат',
          offlineNotice: 'Наша команда сейчас недоступна. Пожалуйста, оставьте сообщение, и мы свяжемся с вами в ближайшее время.',
          offlinePlaceholder: 'Введите ваше сообщение...',
          privacyNotice: 'Мы сохраняем ваши сообщения и файлы для улучшения обслуживания. Ваши данные не используются для других целей.',
          inputPlaceholder: 'Введите сообщение...',
          sendButton: 'Отправить',
          attachButton: 'Прикрепить',
          aiAssistantLabel: 'ИИ-помощник',
          minimizedLabel: 'Поддержка',
        },
      },
    });

    db.prepare(`
      INSERT INTO sites (id, name, status, default_language, settings)
      VALUES (?, ?, 'active', 'en', ?)
    `).run(config.site.id, 'ANRANST Wear Parts', settings);

    // Default domains
    const domains = ['anranst.com', 'www.anranst.com', 'localhost', '127.0.0.1'];
    for (const hostname of domains) {
      db.prepare(`
        INSERT OR IGNORE INTO domains (site_id, hostname, verified)
        VALUES (?, ?, 1)
      `).run(config.site.id, hostname);
    }

    console.log('[DB] Default site seeded');
  }

  // Default AI settings
  const existingAi = db.prepare('SELECT id FROM ai_settings WHERE id = 1').get();
  if (!existingAi) {
    db.prepare(`
      INSERT INTO ai_settings (id, enabled, provider, model, auto_trigger)
      VALUES (1, 1, ?, ?, 0)
    `).run(config.ai.provider, config.ai.model);
    console.log('[DB] Default AI settings seeded');
  }

  // Default quick replies
  const existingReplies = db.prepare('SELECT COUNT(*) as count FROM quick_replies').get();
  if (existingReplies.count === 0) {
    const replies = [
      // English
      ['en', 'Greeting', 'Hello! Thank you for contacting ANRANST. How can we help you today?', 1],
      ['en', 'Price Inquiry', 'For accurate pricing, could you please share: 1) Equipment model, 2) Part number or drawing, 3) Required quantity, 4) Material preference (e.g. Mn18, Cr26)?', 2],
      ['en', 'Lead Time', 'Standard production lead time is 15-25 days depending on the part. Custom orders may take 25-40 days. I will confirm the exact timeline for your order.', 3],
      ['en', 'Shipping', 'We ship worldwide by sea, air, or express (DHL/FedEx). Please share your destination port or city for a shipping quote.', 4],
      ['en', 'Catalog', 'I will send you our product catalog. Could you share your email or WhatsApp number?', 5],
      // Chinese
      ['zh', '问候', '您好！感谢联系安然科技。请问有什么可以帮您？', 1],
      ['zh', '报价', '如需准确报价，请提供：1）设备型号，2）零件图号或图纸，3）需求数量，4）材质偏好（如Mn18、Cr26等）', 2],
      ['zh', '交期', '标准件生产周期15-25天，定制件25-40天，具体交期我帮您确认。', 3],
      ['zh', '物流', '我们支持海运/空运/快递（DHL/FedEx），请告诉我您的目的港口或城市，我帮您查运费。', 4],
      ['zh', '目录', '我给您发送产品目录，请留一下邮箱或微信号。', 5],
      // Russian
      ['ru', 'Приветствие', 'Здравствуйте! Спасибо за обращение в ANRANST. Чем мы можем помочь?', 1],
      ['ru', 'Запрос цены', 'Для точного расчёта цены, пожалуйста, укажите: 1) Модель оборудования, 2) Номер детали или чертёж, 3) Количество, 4) Предпочтительный материал (Mn18, Cr26 и т.д.)', 2],
      ['ru', 'Сроки', 'Стандартный срок производства 15-25 дней, для нестандартных деталей 25-40 дней. Уточню сроки для вашего заказа.', 3],
      ['ru', 'Доставка', 'Мы отправляем по всему миру морем, воздухом или экспресс-доставкой (DHL/FedEx). Укажите порт или город назначения для расчёта стоимости.', 4],
      ['ru', 'Каталог', 'Отправлю вам каталог продукции. Укажите ваш email или номер WhatsApp.', 5],
    ];

    const stmt = db.prepare(`
      INSERT INTO quick_replies (site_id, language, title, content, sort_order)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const [lang, title, content, order] of replies) {
      stmt.run(config.site.id, lang, title, content, order);
    }
    console.log('[DB] Default quick replies seeded');
  }

  // Auto-create admin account from env vars if not exists
  const existingAgent = db.prepare('SELECT id FROM agents WHERE username = ?').get(process.env.ADMIN_USERNAME || 'admin');
  if (!existingAgent) {
    const adminPassword = process.env.ADMIN_PASSWORD || 'Anranst2026!';
    const hash = bcrypt.hashSync(adminPassword, 10);
    db.prepare(`
      INSERT OR IGNORE INTO agents (username, password_hash, display_name, role, status)
      VALUES (?, ?, 'Admin', 'admin', 'offline')
    `).run(process.env.ADMIN_USERNAME || 'admin', hash);
    console.log('[DB] Default admin account created');
  }
}

export function getDb() {
  if (!db) {
    initDb();
  }
  return db;
}

// CLI: run with --init flag to initialize
if (process.argv.includes('--init')) {
  initDb();
  console.log('[DB] Initialization complete');
  process.exit(0);
}
