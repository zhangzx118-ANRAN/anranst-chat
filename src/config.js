import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3100', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',

  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-in-production',
  jwtExpiry: '8h',

  dbPath: process.env.DB_PATH || './data/chat.db',

  r2: {
    accountId: process.env.R2_ACCOUNT_ID || '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
    bucketName: process.env.R2_BUCKET_NAME || 'anranst-chat-attachments',
    endpoint: process.env.R2_ENDPOINT || '',
  },

  ai: {
    provider: process.env.AI_PROVIDER || 'deepseek',
    apiKey: process.env.AI_API_KEY || '',
    model: process.env.AI_MODEL || 'deepseek-chat',
    baseUrl: process.env.AI_BASE_URL || 'https://api.deepseek.com/v1',
    embeddingApiKey: process.env.EMBEDDING_API_KEY || '',
    embeddingModel: process.env.EMBEDDING_MODEL || 'text-embedding-3-small',
  },

  site: {
    id: process.env.SITE_ID || 'anranst-com',
    whatsappNumber: process.env.WHATSAPP || process.env.WHATSAPP_NUMBER || '8615637973199',
    wechatId: process.env.WECHAT || process.env.WECHAT_ID || 'anran-wear-parts',
  },

  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean),

  upload: {
    maxFileSize: 20 * 1024 * 1024, // 20MB
    maxFiles: 5,
    allowedTypes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
    ],
    allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.docx', '.xlsx'],
    retentionDays: 180,
  },

  rateLimit: {
    messageWindowMs: 60 * 1000, // 1 minute
    messageMax: 30,
    uploadWindowMs: 60 * 1000,
    uploadMax: 10,
    loginWindowMs: 60 * 1000,
    loginMax: 5,
  },

  trigger: {
    cardDelaySec: 5,
    chatDelaySec: 30,
    cardCooldownMin: 30, // don't re-show card for 30 min after dismiss
  },
};
