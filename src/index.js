import express from 'express';
import http from 'http';
import { config } from './config.js';
import { initDb } from './db.js';
import { initWebSocket } from './ws/server.js';
import { originCheck } from './middleware/originCheck.js';
import { authRequired } from './middleware/auth.js';
import { uploadRateLimit } from './middleware/rateLimit.js';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from './db.js';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Import route handlers
import * as apiRoutes from './routes/api.js';
import * as adminRoutes from './routes/admin.js';

// Initialize database
initDb();

const app = express();
const server = http.createServer(app);

// Initialize WebSocket
initWebSocket(server);

// Middleware
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Static files for widget and admin
const publicDir = path.join(__dirname, '..', 'public');
app.use('/widget', express.static(path.join(publicDir, 'widget'), {
  maxAge: config.isProd ? '1h' : 0,
}));
app.use('/assets', express.static(path.join(publicDir, 'assets'), {
  maxAge: '1d',
}));
app.use('/admin', express.static(path.join(publicDir, 'admin'), {
  maxAge: 0,
}));

// === Visitor API ===
const apiRouter = express.Router();
apiRouter.use(originCheck);

apiRouter.get('/config/:site_id', apiRoutes.getSiteConfig);
apiRouter.get('/status/:site_id', apiRoutes.getAgentStatus);
apiRouter.post('/session', apiRoutes.createSession);
apiRouter.get('/session/:token', apiRoutes.getSession);
apiRouter.post('/conversation', apiRoutes.createConversation);
apiRouter.get('/messages/:conversation_id', apiRoutes.getMessages);
apiRouter.post('/messages', apiRoutes.sendMessage);
apiRouter.post('/offline', apiRoutes.submitOffline);
apiRouter.post('/page-context', apiRoutes.updatePageContext);

// File upload (local storage for now, R2 later)
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const uploadDir = path.join(__dirname, '..', 'data', 'attachments');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${uuidv4()}${ext}`);
    },
  }),
  limits: {
    fileSize: config.upload.maxFileSize,
    files: config.upload.maxFiles,
  },
  fileFilter: (req, file, cb) => {
    if (config.upload.allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type ${file.mimetype} not allowed`));
    }
  },
});

apiRouter.post('/upload', uploadRateLimit, (req, res, next) => {
  upload.array('files', config.upload.maxFiles)(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }
    next();
  });
}, (req, res) => {
  const db = getDb();
  const { conversation_id, session_token } = req.body;

  if (!req.files || req.files.length === 0) {
    return res.status(400).json({ error: 'No files uploaded' });
  }

  const attachments = [];
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + config.upload.retentionDays);

  for (const file of req.files) {
    const attachmentId = uuidv4();
    const r2Key = `attachments/${file.filename}`; // Local path for now

    db.prepare(`
      INSERT INTO attachments (id, conversation_id, original_name, stored_name, mime_type, size, uploaded_by, r2_key, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, 'visitor', ?, ?)
    `).run(attachmentId, conversation_id, file.originalname, file.filename, file.mimetype, file.size, r2Key, expiresAt.toISOString());

    // Create message with attachment
    const messageId = uuidv4();
    db.prepare(`
      INSERT INTO messages (id, conversation_id, sender, content, message_type, attachment_id)
      VALUES (?, ?, 'visitor', ?, 'file', ?)
    `).run(messageId, conversation_id, file.originalname, attachmentId);

    attachments.push({
      id: attachmentId,
      message_id: messageId,
      original_name: file.originalname,
      size: file.size,
      mime_type: file.mimetype,
    });

    // Notify via WebSocket
    if (global.onNewVisitorMessage) {
      const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId);
      global.onNewVisitorMessage(conversation_id, message);
    }
  }

  res.json({ attachments });
});

// Download attachment
apiRouter.get('/attachment/:id', async (req, res) => {
  const db = getDb();
  const { id } = req.params;
  const { token } = req.query;

  // Verify session
  if (token) {
    const session = db.prepare('SELECT * FROM visitor_sessions WHERE token = ?').get(token);
    if (!session) {
      return res.status(403).json({ error: 'Invalid session' });
    }
  }

  const attachment = db.prepare('SELECT * FROM attachments WHERE id = ?').get(id);
  if (!attachment) {
    return res.status(404).json({ error: 'Attachment not found' });
  }

  // Check expiry
  if (new Date(attachment.expires_at) < new Date()) {
    return res.status(410).json({ error: 'Attachment expired' });
  }

  const filePath = path.join(__dirname, '..', 'data', 'attachments', attachment.stored_name);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  res.download(filePath, attachment.original_name);
});

app.use('/api', apiRouter);

// === Admin API ===
const adminRouter = express.Router();

adminRouter.post('/login', adminRoutes.adminLogin);

// Protected routes
adminRouter.use(authRequired);

adminRouter.get('/conversations', adminRoutes.getConversations);
adminRouter.get('/conversations/:id', adminRoutes.getConversationDetail);
adminRouter.post('/conversations/:id/messages', adminRoutes.agentSendMessage);
adminRouter.patch('/conversations/:id', adminRoutes.updateConversation);
adminRouter.get('/sites', adminRoutes.getSites);
adminRouter.get('/quick-replies', adminRoutes.getQuickReplies);
adminRouter.get('/stats', adminRoutes.getStats);
adminRouter.get('/agent/status', adminRoutes.getAgentStatusAdmin);
adminRouter.patch('/agent/status', adminRoutes.updateAgentStatus);
adminRouter.get('/ai-settings', adminRoutes.getAiSettings);
adminRouter.patch('/ai-settings', adminRoutes.updateAiSettings);
adminRouter.put('/ai-settings', adminRoutes.updateAiSettings);

app.use('/admin/api', adminRouter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Root
app.get('/', (req, res) => {
  res.json({
    name: 'ANRANST Chat System',
    version: '1.0.0',
    status: 'running',
  });
});

// Start server
server.listen(config.port, () => {
  console.log(`[Server] ANRANST Chat System running on port ${config.port}`);
  console.log(`[Server] Environment: ${config.nodeEnv}`);
  console.log(`[Server] WebSocket: /ws`);
  console.log(`[Server] Admin panel: /admin`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[Server] SIGTERM received, shutting down...');
  server.close(() => {
    console.log('[Server] Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('[Server] SIGINT received, shutting down...');
  server.close(() => {
    console.log('[Server] Server closed');
    process.exit(0);
  });
});
