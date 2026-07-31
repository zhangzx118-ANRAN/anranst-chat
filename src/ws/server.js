import { WebSocketServer } from 'ws';
import { getDb } from '../db.js';
import pkg from 'jsonwebtoken';
const { verify: jwtVerify } = pkg;
import { config } from '../config.js';
import { v4 as uuidv4 } from 'uuid';

let wss = null;

// Map: visitorToken -> ws connection
const visitorConnections = new Map();
// Map: conversationId -> Set of ws connections (for admin)
const adminConnections = new Map();
// Map: agentId -> ws connection
const agentConnections = new Map();

export function initWebSocket(server) {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    const type = url.searchParams.get('type'); // 'visitor' or 'admin'
    const token = url.searchParams.get('token');
    const conversationId = url.searchParams.get('conversation_id');

    if (type === 'admin') {
      handleAdminConnection(ws, token);
    } else {
      handleVisitorConnection(ws, token, conversationId);
    }

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        handleMessage(ws, msg, type);
      } catch (e) {
        console.error('[WS] Parse error:', e.message);
      }
    });

    ws.on('close', () => {
      // Remove from all maps
      for (const [key, conn] of visitorConnections) {
        if (conn === ws) {
          visitorConnections.delete(key);
          break;
        }
      }
      for (const [key, set] of adminConnections) {
        set.delete(ws);
        if (set.size === 0) adminConnections.delete(key);
      }
      for (const [key, conn] of agentConnections) {
        if (conn === ws) {
          agentConnections.delete(key);
          break;
        }
      }
    });

    ws.on('error', (err) => {
      console.error('[WS] Error:', err.message);
    });
  });

  // Set up global event handlers
  global.onNewVisitorMessage = (conversationId, message) => {
    notifyAdmins(conversationId, {
      type: 'new:message',
      data: { conversation_id: conversationId, message },
    });
  };

  global.onNewAgentMessage = (conversationId, message, agent) => {
    // Send to visitor
    const visitorWs = findVisitorByConversation(conversationId);
    if (visitorWs && visitorWs.readyState === 1) {
      visitorWs.send(JSON.stringify({
        type: 'message:receive',
        data: {
          id: message.id,
          sender: 'agent',
          content: message.content,
          message_type: message.message_type,
          timestamp: message.created_at,
        },
      }));
    }
    // Also notify other admins
    notifyAdmins(conversationId, {
      type: 'message:sent',
      data: { conversation_id: conversationId, message },
    });
  };

  global.onNewOfflineMessage = (conversationId) => {
    notifyAllAdmins({
      type: 'new:conversation',
      data: { conversation_id: conversationId, source: 'offline' },
    });
  };

  global.onConversationStatusChange = (conversationId, status) => {
    // Notify visitor
    const visitorWs = findVisitorByConversation(conversationId);
    if (visitorWs && visitorWs.readyState === 1) {
      visitorWs.send(JSON.stringify({
        type: 'system',
        data: { type: 'status_change', status },
      }));
    }
    notifyAdmins(conversationId, {
      type: 'conversation:status',
      data: { conversation_id: conversationId, status },
    });
  };

  global.onAgentStatusChange = (agentId, status, displayName) => {
    // Notify all visitors that agent status changed
    for (const [token, ws] of visitorConnections) {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({
          type: 'agent:status',
          data: { online: status === 'online', agent_name: displayName },
        }));
      }
    }
  };

  console.log('[WS] WebSocket server initialized on /ws');
}

function handleVisitorConnection(ws, token, conversationId) {
  if (!token) {
    ws.close(4001, 'Token required');
    return;
  }

  visitorConnections.set(token, ws);
  ws.visitorToken = token;
  ws.conversationId = conversationId;
  ws.type = 'visitor';

  // Send current agent status
  const db = getDb();
  const agent = db.prepare("SELECT status, display_name FROM agents WHERE status = 'online' LIMIT 1").get();
  ws.send(JSON.stringify({
    type: 'agent:status',
    data: { online: !!agent, agent_name: agent?.display_name || null },
  }));
}

function handleAdminConnection(ws, token) {
  if (!token) {
    ws.close(4001, 'Token required');
    return;
  }

  try {
    const decoded = jwtVerify(token, config.jwtSecret);
    ws.agentId = decoded.id;
    ws.type = 'admin';
    agentConnections.set(decoded.id, ws);
  } catch (e) {
    ws.close(4001, 'Invalid token');
    return;
  }
}

function handleMessage(ws, msg, type) {
  switch (msg.type) {
    case 'message:send':
      // Visitor sends message via WS
      if (ws.type === 'visitor') {
        handleVisitorMessage(ws, msg.data);
      }
      break;
    case 'page:context':
      // Visitor updates page context
      if (ws.type === 'visitor') {
        updatePageContext(ws, msg.data);
      }
      break;
    case 'subscribe:conversation':
      // Admin subscribes to a conversation
      if (ws.type === 'admin') {
        subscribeToConversation(ws, msg.data?.conversation_id);
      }
      break;
    case 'typing':
      // Typing indicator
      handleTyping(ws, msg.data, type);
      break;
    case 'ping':
      ws.send(JSON.stringify({ type: 'pong' }));
      break;
  }
}

function handleVisitorMessage(ws, data) {
  const { conversation_id, content } = data;
  if (!conversation_id || !content) return;

  const db = getDb();

  // Save message
  const messageId = uuidv4();
  db.prepare(`
    INSERT INTO messages (id, conversation_id, sender, content, message_type)
    VALUES (?, ?, 'visitor', ?, 'text')
  `).run(messageId, conversation_id, content);

  // Update session
  db.prepare('UPDATE visitor_sessions SET last_active_at = datetime(\'now\') WHERE token = ?').run(ws.visitorToken);

  const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);

  // Notify admins
  notifyAdmins(conversation_id, {
    type: 'new:message',
    data: { conversation_id, message },
  });
}

function updatePageContext(ws, data) {
  if (!ws.visitorToken) return;
  const db = getDb();
  db.prepare(`
    UPDATE visitor_sessions 
    SET current_page_url = ?, current_page_title = ?, last_active_at = datetime('now')
    WHERE token = ?
  `).run(data?.url || null, data?.title || null, ws.visitorToken);
}

function subscribeToConversation(ws, conversationId) {
  if (!adminConnections.has(conversationId)) {
    adminConnections.set(conversationId, new Set());
  }
  adminConnections.get(conversationId).add(ws);
}

function handleTyping(ws, data, type) {
  if (type === 'visitor' && ws.conversationId) {
    notifyAdmins(ws.conversationId, {
      type: 'typing',
      data: { is_typing: data?.is_typing, sender: 'visitor' },
    });
  } else if (type === 'admin' && data?.conversation_id) {
    const visitorWs = findVisitorByConversation(data.conversation_id);
    if (visitorWs && visitorWs.readyState === 1) {
      visitorWs.send(JSON.stringify({
        type: 'typing',
        data: { is_typing: data?.is_typing, sender: 'agent' },
      }));
    }
  }
}

function findVisitorByConversation(conversationId) {
  for (const [token, ws] of visitorConnections) {
    if (ws.conversationId === conversationId) {
      return ws;
    }
  }
  return null;
}

function notifyAdmins(conversationId, event) {
  const set = adminConnections.get(conversationId);
  if (set) {
    const msg = JSON.stringify(event);
    for (const ws of set) {
      if (ws.readyState === 1) {
        ws.send(msg);
      }
    }
  }

  // Also notify all admins who don't have a specific subscription
  for (const [agentId, ws] of agentConnections) {
    if (ws.readyState === 1 && !set?.has(ws)) {
      ws.send(JSON.stringify(event));
    }
  }
}

function notifyAllAdmins(event) {
  const msg = JSON.stringify(event);
  for (const [agentId, ws] of agentConnections) {
    if (ws.readyState === 1) {
      ws.send(msg);
    }
  }
}
