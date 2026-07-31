import jwtLib from 'jsonwebtoken';
const { sign: jwtSign, verify: jwtVerify } = jwtLib;
import { config } from '../config.js';

export function authRequired(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.slice(7);
  try {
    const decoded = jwtVerify(token, config.jwtSecret);
    req.agent = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function generateToken(agent) {
  return jwtSign(
    {
      id: agent.id,
      username: agent.username,
      displayName: agent.display_name,
      role: agent.role,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiry }
  );
}
