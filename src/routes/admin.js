import { v4 as uuidv4 } from 'uuid';
import bcryptLib from 'bcryptjs';
const bcrypt = bcryptLib;
import { getDb } from '../db.js';
import { generateToken } from '../middleware/auth.js';
import { loginRateLimit } from '../middleware/rateLimit.js';

/**
 * Admin login
 */
export function adminLogin(req, res) {
  loginRateLimit(req, res, () => {
    const db = getDb();
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const agent = db.prepare('SELECT * FROM agents WHERE username = ?').get(username);
    if (!agent) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const valid = bcrypt.compareSync(password, agent.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Update agent status to online
    db.prepare('UPDATE agents SET status = ? WHERE id = ?').run('online', agent.id);

    const token = generateToken(agent);
    res.json({
      token,
      agent: {
        id: agent.id,
        username: agent.username,
        display_name: agent.display_name,
        role: agent.role,
      },
    });
  });
}

/**
 * Get conversations list
 */
export function getConversations(req, res) {
  const db = getDb();
  const { status, site_id, language } = req.query;

  let query = `
    SELECT 
      c.*,
      s.default_language,
      vs.language as visitor_language,
      vs.current_page_url,
      vs.current_page_title,
      (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) as last_message,
      (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) as last_message_at,
      (SELECT COUNT(*) FROM messages WHERE conversation_id = c.id AND sender = 'visitor') as visitor_msg_count,
      (SELECT COUNT(*) FROM messages WHERE conversation_id = c.id AND sender = 'agent') as agent_msg_count,
      0 as unread_count
    FROM conversations c
    JOIN visitor_sessions vs ON c.session_token = vs.token
    JOIN sites s ON c.site_id = s.id
    WHERE 1=1
  `;
  const params = [];

  if (status) {
    query += ' AND c.status = ?';
    params.push(status);
  }
  if (site_id) {
    query += ' AND c.site_id = ?';
    params.push(site_id);
  }

  query += ' ORDER BY c.created_at DESC LIMIT 100';

  const conversations = db.prepare(query).all(...params);
  res.json({ conversations });
}

/**
 * Get conversation detail
 */
export function getConversationDetail(req, res) {
  const db = getDb();
  const { id } = req.params;

  const conversation = db.prepare(`
    SELECT c.*, s.name as site_name, s.default_language,
      vs.language as visitor_language, vs.current_page_url, vs.current_page_title, vs.referrer,
      vs.utm_source, vs.utm_medium, vs.utm_campaign, vs.created_at as session_created_at
    FROM conversations c
    JOIN visitor_sessions vs ON c.session_token = vs.token
    JOIN sites s ON c.site_id = s.id
    WHERE c.id = ?
  `).get(id);

  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }

  const messages = db.prepare(`
    SELECT m.*, a.original_name as attachment_name, a.size as attachment_size, 
      a.mime_type as attachment_mime, a.id as attachment_id
    FROM messages m
    LEFT JOIN attachments a ON m.attachment_id = a.id
    WHERE m.conversation_id = ?
    ORDER BY m.created_at ASC
  `).all(id);

  // Build response with fields the frontend expects
  res.json({
    conversation: {
      ...conversation,
      id: conversation.id,
      visitor_name: 'Visitor',
      visitor_language: conversation.visitor_language || conversation.default_language || 'en',
      page_context: {
        url: conversation.current_page_url,
        title: conversation.current_page_title,
      },
    },
    messages: messages.map(m => ({
      ...m,
      sender_type: m.sender, // Map sender to sender_type for frontend compatibility
    })),
  });
}

/**
 * Agent sends a message
 */
export function agentSendMessage(req, res) {
  const db = getDb();
  const { id } = req.params;
  const { content } = req.body;

  if (!content || content.trim().length === 0) {
    return res.status(400).json({ error: 'Message content is required' });
  }

  const conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }

  const messageId = uuidv4();
  db.prepare(`
    INSERT INTO messages (id, conversation_id, sender, content, message_type)
    VALUES (?, ?, 'agent', ?, 'text')
  `).run(messageId, id, content);

  const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);

  res.json({ 
    message: {
      ...message,
      sender_type: message.sender,
    }
  });

  // Notify via WebSocket
  if (global.onNewAgentMessage) {
    global.onNewAgentMessage(id, message, req.agent);
  }
}

/**
 * Update conversation status
 */
export function updateConversation(req, res) {
  const db = getDb();
  const { id } = req.params;
  const { status } = req.body;

  if (!['active', 'waiting', 'closed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  const conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }

  if (status === 'closed') {
    db.prepare('UPDATE conversations SET status = ?, closed_at = datetime(\'now\') WHERE id = ?').run(status, id);
  } else {
    db.prepare('UPDATE conversations SET status = ?, closed_at = NULL WHERE id = ?').run(status, id);
  }

  res.json({ success: true });

  if (global.onConversationStatusChange) {
    global.onConversationStatusChange(id, status);
  }
}

/**
 * Get sites list
 */
export function getSites(req, res) {
  const db = getDb();
  const sites = db.prepare('SELECT id, name, status, default_language, created_at FROM sites').all();
  res.json({ sites });
}

/**
 * Get quick replies
 */
export function getQuickReplies(req, res) {
  const db = getDb();
  const { site_id, language } = req.query;

  let query = 'SELECT * FROM quick_replies WHERE 1=1';
  const params = [];

  if (site_id) {
    query += ' AND site_id = ?';
    params.push(site_id);
  }
  if (language) {
    query += ' AND language = ?';
    params.push(language);
  }

  query += ' ORDER BY sort_order ASC';

  const replies = db.prepare(query).all(...params);
  res.json({ replies });
}

/**
 * Get basic stats
 */
export function getStats(req, res) {
  const db = getDb();

  const today = new Date().toISOString().slice(0, 10);

  const stats = {
    total_conversations: db.prepare('SELECT COUNT(*) as count FROM conversations').get().count,
    active_conversations: db.prepare("SELECT COUNT(*) as count FROM conversations WHERE status = 'active'").get().count,
    pending_conversations: db.prepare("SELECT COUNT(*) as count FROM conversations WHERE status = 'waiting'").get().count,
    total_messages: db.prepare('SELECT COUNT(*) as count FROM messages').get().count,
    visitor_messages: db.prepare("SELECT COUNT(*) as count FROM messages WHERE sender = 'visitor'").get().count,
    agent_messages: db.prepare("SELECT COUNT(*) as count FROM messages WHERE sender = 'agent'").get().count,
    today_conversations: db.prepare("SELECT COUNT(*) as count FROM conversations WHERE date(created_at) = ?").get(today).count,
    today_messages: db.prepare("SELECT COUNT(*) as count FROM messages WHERE date(created_at) = ?").get(today).count,
    online_agents: db.prepare("SELECT COUNT(*) as count FROM agents WHERE status = 'online'").get().count,
    offline_messages: db.prepare("SELECT COUNT(*) as count FROM conversations WHERE trigger_source = 'offline_message'").get().count,
  };

  res.json({ stats });
}

/**
 * Update agent status
 */
export function updateAgentStatus(req, res) {
  const db = getDb();
  const { status } = req.body;

  if (!['online', 'busy', 'offline'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  db.prepare('UPDATE agents SET status = ? WHERE id = ?').run(status, req.agent.id);

  const agent = db.prepare('SELECT display_name FROM agents WHERE id = ?').get(req.agent.id);
  
  res.json({ 
    success: true, 
    status: status,
    agent_name: agent?.display_name || 'Admin',
  });

  if (global.onAgentStatusChange) {
    global.onAgentStatusChange(req.agent.id, status, req.agent.display_name);
  }
}

/**
 * Get agent status
 */
export function getAgentStatusAdmin(req, res) {
  const db = getDb();
  const agent = db.prepare('SELECT status, display_name FROM agents WHERE id = ?').get(req.agent.id);
  
  res.json({
    status: agent?.status || 'offline',
    agent_name: agent?.display_name || 'Admin',
  });
}

/**
 * Get AI settings
 */
export function getAiSettings(req, res) {
  const db = getDb();
  const settings = db.prepare('SELECT * FROM ai_settings WHERE id = 1').get();
  
  // Also get trigger settings from site
  const site = db.prepare('SELECT * FROM sites WHERE id = ?').get('anranst-com');
  let trigger = { cardDelaySec: 5, chatDelaySec: 30 };
  if (site) {
    const siteSettings = JSON.parse(site.settings || '{}');
    if (siteSettings.trigger) trigger = siteSettings.trigger;
  }
  
  if (!settings) {
    return res.json({
      settings: {
        ai_enabled: 0,
        ai_model: 'deepseek-chat',
        ai_system_prompt: '',
        card_delay_sec: trigger.cardDelaySec,
        chat_delay_sec: trigger.chatDelaySec,
      }
    });
  }

  // Don't expose API key
  const { api_key, ...safeSettings } = settings;
  res.json({
    settings: {
      ai_enabled: safeSettings.enabled,
      ai_model: safeSettings.model,
      ai_system_prompt: safeSettings.system_prompt || '',
      card_delay_sec: trigger.cardDelaySec,
      chat_delay_sec: trigger.chatDelaySec,
    }
  });
}

/**
 * Update AI settings
 */
export function updateAiSettings(req, res) {
  const db = getDb();
  const body = req.body;
  
  // Accept both frontend field names and native field names
  const enabled = body.ai_enabled !== undefined ? body.ai_enabled : (body.enabled !== undefined ? body.enabled : true);
  const model = body.ai_model || body.model || 'deepseek-chat';
  const systemPrompt = body.ai_system_prompt || body.system_prompt || '';
  const cardDelay = body.card_delay_sec;
  const chatDelay = body.chat_delay_sec;
  
  // Check if ai_settings row exists
  const existing = db.prepare('SELECT * FROM ai_settings WHERE id = 1').get();
  
  if (existing) {
    db.prepare(`
      UPDATE ai_settings 
      SET enabled = ?, model = ?, system_prompt = ?, updated_at = datetime('now')
      WHERE id = 1
    `).run(enabled ? 1 : 0, model, systemPrompt);
  } else {
    db.prepare(`
      INSERT INTO ai_settings (id, enabled, provider, model, system_prompt, auto_trigger, temperature, max_tokens)
      VALUES (1, ?, 'deepseek', ?, ?, 0, 0.3, 1000)
    `).run(enabled ? 1 : 0, model, systemPrompt);
  }

  // Update trigger settings in sites table
  if (cardDelay !== undefined || chatDelay !== undefined) {
    const site = db.prepare('SELECT * FROM sites WHERE id = ?').get('anranst-com');
    if (site) {
      const settings = JSON.parse(site.settings || '{}');
      if (!settings.trigger) settings.trigger = {};
      if (cardDelay !== undefined) settings.trigger.cardDelaySec = cardDelay;
      if (chatDelay !== undefined) settings.trigger.chatDelaySec = chatDelay;
      db.prepare('UPDATE sites SET settings = ? WHERE id = ?').run(JSON.stringify(settings), 'anranst-com');
    }
  }

  res.json({ success: true });
}
