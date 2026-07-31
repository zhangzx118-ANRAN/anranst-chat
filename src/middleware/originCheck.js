import { config } from '../config.js';

/**
 * Origin checker middleware
 * Validates that the request comes from an allowed domain
 */
export function originCheck(req, res, next) {
  const origin = req.headers.origin || req.headers.referer || '';
  
  // In development, allow all
  if (!config.isProd) {
    return next();
  }

  // Check if origin matches any allowed origin
  const isAllowed = config.allowedOrigins.some(allowed => {
    if (origin === allowed) return true;
    if (origin.startsWith(allowed)) return true;
    return false;
  });

  if (!isAllowed && origin) {
    // Extract hostname for logging
    let hostname = '';
    try {
      hostname = new URL(origin).hostname;
    } catch (e) {
      hostname = origin;
    }

    // Check domains table
    // For now, reject if not in allowed list
    console.warn(`[OriginCheck] Rejected origin: ${origin} (hostname: ${hostname})`);
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  next();
}

/**
 * Extract hostname from origin/referer
 */
export function getHostname(req) {
  const origin = req.headers.origin || req.headers.referer || '';
  try {
    if (origin) {
      return new URL(origin).hostname;
    }
  } catch (e) {
    // ignore
  }
  return '';
}
