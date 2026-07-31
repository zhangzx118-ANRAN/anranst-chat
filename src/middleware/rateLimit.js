import { config } from '../config.js';

const buckets = new Map();

/**
 * Simple in-memory rate limiter
 * @param {string} key - Identifier (IP or user ID)
 * @param {number} max - Max requests in window
 * @param {number} windowMs - Window in milliseconds
 * @returns {boolean} - true if request allowed, false if rate limited
 */
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (bucket.count >= max) {
    return false;
  }

  bucket.count++;
  return true;
}

// Cleanup expired buckets every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt < now) {
      buckets.delete(key);
    }
  }
}, 5 * 60 * 1000);

export function messageRateLimit(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress;
  const allowed = rateLimit(`msg:${ip}`, config.rateLimit.messageMax, config.rateLimit.messageWindowMs);
  if (!allowed) {
    return res.status(429).json({ error: 'Too many messages. Please slow down.' });
  }
  next();
}

export function uploadRateLimit(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress;
  const allowed = rateLimit(`upload:${ip}`, config.rateLimit.uploadMax, config.rateLimit.uploadWindowMs);
  if (!allowed) {
    return res.status(429).json({ error: 'Too many uploads. Please slow down.' });
  }
  next();
}

export function loginRateLimit(req, res, next) {
  const ip = req.ip || req.connection.remoteAddress;
  const allowed = rateLimit(`login:${ip}`, config.rateLimit.loginMax, config.rateLimit.loginWindowMs);
  if (!allowed) {
    return res.status(429).json({ error: 'Too many login attempts. Please try again later.' });
  }
  next();
}
