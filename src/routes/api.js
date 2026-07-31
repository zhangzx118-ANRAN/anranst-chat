import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db.js';
import { config } from '../config.js';
import { originCheck, getHostname } from '../middleware/originCheck.js';
import { messageRateLimit, uploadRateLimit } from '../middleware/rateLimit.js';

/**
 * Get site config for widget
 */
export function getSiteConfig(req, res) {
  const db = getDb();
  const { site_id } = req.params;

  const site = db.prepare('SELECT * FROM sites WHERE id = ? AND status = ?').get(site_id, 'active');
  if (!site) {
    return res.status(404).json({ error: 'Site not found' });
  }

  // Check domain
  const hostname = getHostname(req);
  if (hostname) {
    const domain = db.prepare('SELECT * FROM domains WHERE site_id = ? AND hostname = ? AND verified = 1')
      .get(site_id, hostname);
    if (!domain && config.isProd) {
      return res.status(403).json({ error: 'Domain not verified' });
    }
  }

  const settings = JSON.parse(site.settings || '{}');

  res.json({
    site_id: site.id,
    name: site.name,
    default_language: site.default_language,
    settings: {
      brandName: settings.brandName || 'ANRANST',
      brandColor: settings.brandColor || '#2E7DD1',
      whatsappNumber: settings.whatsappNumber || config.site.whatsappNumber,
      wechatId: settings.wechatId || config.site.wechatId,
      wechatQrPath: settings.wechatQrPath || '',
      trigger: settings.trigger || config.trigger,
      i18n: settings.i18n || {},
    },
  });
}

/**
 * Get agent online status
 */
export function getAgentStatus(req, res) {
  const db = getDb();
  const { site_id } = req.params;

  const agent = db.prepare(`
    SELECT status, display_name FROM agents 
    WHERE status = 'online' 
    LIMIT 1
  `).get();

  res.json({
    online: !!agent,
    agent_name: agent?.display_name || null,
  });
}

/**
 * Create visitor session
 */
export function createSession(req, res) {
  const db = getDb();
  const { site_id } = req.body;

  if (!site_id) {
    return res.status(400).json({ error: 'site_id is required' });
  }

  const site = db.prepare('SELECT * FROM sites WHERE id = ? AND status = ?').get(site_id, 'active');
  if (!site) {
    return res.status(404).json({ error: 'Site not found' });
  }

  const token = uuidv4();
  const { language, page_url, page_title, referrer, utm_source, utm_medium, utm_campaign } = req.body;

  db.prepare(`
    INSERT INTO visitor_sessions (token, site_id, language, current_page_url, current_page_title, referrer, utm_source, utm_medium, utm_campaign)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(token, site_id, language || null, page_url || null, page_title || null, referrer || null, utm_source || null, utm_medium || null, utm_campaign || null);

  res.json({ token });
}

/**
 * Restore session
 */
export function getSession(req, res) {
  const db = getDb();
  const { token } = req.params;

  const session = db.prepare('SELECT * FROM visitor_sessions WHERE token = ?').get(token);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  // Update last active
  db.prepare('UPDATE visitor_sessions SET last_active_at = datetime(\'now\') WHERE token = ?').run(token);

  res.json({ session });
}

/**
 * Create or get conversation
 */
export function createConversation(req, res) {
  const db = getDb();
  const { token, trigger_source } = req.body;

  const session = db.prepare('SELECT * FROM visitor_sessions WHERE token = ?').get(token);
  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  // Check for existing active conversation
  const existing = db.prepare(`
    SELECT * FROM conversations 
    WHERE session_token = ? AND status = 'active'
    ORDER BY created_at DESC LIMIT 1
  `).get(token);

  if (existing) {
    return res.json({ conversation_id: existing.id });
  }

  const conversationId = uuidv4();
  db.prepare(`
    INSERT INTO conversations (id, site_id, session_token, status, trigger_source)
    VALUES (?, ?, ?, 'active', ?)
  `).run(conversationId, session.site_id, token, trigger_source || 'manual_click');

  res.json({ conversation_id: conversationId });
}

/**
 * Get messages for a conversation
 */
export function getMessages(req, res) {
  const db = getDb();
  const { conversation_id } = req.params;

  const messages = db.prepare(`
    SELECT m.*, a.original_name as attachment_name, a.size as attachment_size, a.mime_type as attachment_mime
    FROM messages m
    LEFT JOIN attachments a ON m.attachment_id = a.id
    WHERE m.conversation_id = ?
    ORDER BY m.created_at ASC
  `).all(conversation_id);

  res.json({ messages });
}

/**
 * Send a message from visitor
 */
export function sendMessage(req, res) {
  const db = getDb();
  const { conversation_id, content, session_token } = req.body;

  if (!conversation_id || !content) {
    return res.status(400).json({ error: 'conversation_id and content are required' });
  }

  // Verify conversation
  const conversation = db.prepare('SELECT * FROM conversations WHERE id = ? AND status = ?').get(conversation_id, 'active');
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found or closed' });
  }

  // Update session last active
  if (session_token) {
    db.prepare('UPDATE visitor_sessions SET last_active_at = datetime(\'now\') WHERE token = ?').run(session_token);
  }

  const messageId = uuidv4();
  db.prepare(`
    INSERT INTO messages (id, conversation_id, sender, content, message_type)
    VALUES (?, ?, 'visitor', ?, 'text')
  `).run(messageId, conversation_id, content);

  const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);

  res.json({ message });

  // Notify via WebSocket (handled by ws server via event emitter)
  if (global.onNewVisitorMessage) {
    global.onNewVisitorMessage(conversation_id, message);
  }
}

/**
 * Submit offline message
 */
export function submitOffline(req, res) {
  const db = getDb();
  const { site_id, name, email, message, session_token } = req.body;

  if (!message || message.trim().length === 0) {
    return res.status(400).json({ error: 'Message is required' });
  }

  // Create conversation as offline
  let conversationId = null;
  if (session_token) {
    const session = db.prepare('SELECT * FROM visitor_sessions WHERE token = ?').get(session_token);
    if (session) {
      conversationId = uuidv4();
      db.prepare(`
        INSERT INTO conversations (id, site_id, session_token, status, trigger_source)
        VALUES (?, ?, ?, 'waiting', 'offline_message')
      `).run(conversationId, session.site_id, session_token);

      const msgId = uuidv4();
      const content = `[Offline Message]\nName: ${name || 'N/A'}\nEmail: ${email || 'N/A'}\n\n${message}`;
      db.prepare(`
        INSERT INTO messages (id, conversation_id, sender, content, message_type)
        VALUES (?, ?, 'visitor', ?, 'text')
      `).run(msgId, conversationId, content);
    }
  }

  res.json({ success: true, conversation_id: conversationId });

  if (global.onNewOfflineMessage && conversationId) {
    global.onNewOfflineMessage(conversationId);
  }
}

/**
 * Update page context
 */
export function updatePageContext(req, res) {
  const db = getDb();
  const { token } = req.body;

  if (!token) {
    return res.status(400).json({ error: 'token is required' });
  }

  const { page_url, page_title } = req.body;

  db.prepare(`
    UPDATE visitor_sessions 
    SET current_page_url = ?, current_page_title = ?, last_active_at = datetime('now')
    WHERE token = ?
  `).run(page_url || null, page_title || null, token);

  res.json({ success: true });
}
