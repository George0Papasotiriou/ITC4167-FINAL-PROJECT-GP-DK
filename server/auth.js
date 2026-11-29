import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { hashKey } from './lib/services.js';

const COOKIE = 'rh_session';
const isProd = process.env.NODE_ENV === 'production';
const SECRET = process.env.JWT_SECRET || (isProd ? crypto.randomBytes(32).toString('hex') : 'dev-only-secret-change-me');
if (isProd && !process.env.JWT_SECRET) console.warn('[auth] JWT_SECRET not set: using a random secret; sessions and 2FA secrets reset on every restart.');

export function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id, role: user.role, typ: 'session' }, SECRET, { expiresIn: '7d' });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: 7 * 24 * 3600 * 1000, path: '/' });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: '/' });
}

/** Short-lived token proving the password step succeeded; only valid for /auth/mfa/verify. */
export const issueMfaChallenge = (user) => jwt.sign({ sub: user.id, typ: 'mfa' }, SECRET, { expiresIn: '5m' });
export function readMfaChallenge(token) {
  const p = jwt.verify(token, SECRET);
  if (p.typ !== 'mfa') throw new Error('wrong token type');
  return p.sub;
}

export const publicUser = (u) =>
  u && {
    id: u.id, name: u.name, email: u.email, role: u.role, partner_id: u.partner_id, district: u.district, city: u.city,
    lat: u.lat, lng: u.lng, avatar_hue: u.avatar_hue, is_demo: !!u.is_demo, created_at: u.created_at, mfa_enabled: !!u.mfa_enabled,
    consents: { analytics: !!u.consent_analytics, location: !!u.consent_location, marketing: !!u.consent_marketing },
  };

/** Attach req.user from the session cookie, if valid. */
export function sessionMiddleware(db) {
  const byId = db.prepare('SELECT * FROM users WHERE id = ? AND deleted = 0');
  const touch = db.prepare("UPDATE users SET last_active = datetime('now') WHERE id = ?");
  return (req, _res, next) => {
    const token = req.cookies?.[COOKIE];
    if (token) {
      try {
        const payload = jwt.verify(token, SECRET);
        const u = payload.typ === 'mfa' ? null : byId.get(payload.sub);
        if (u) { req.user = u; touch.run(u.id); }
      } catch { /* invalid or expired */ }
    }
    next();
  };
}

export const requireAuth = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Please sign in' }));

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please sign in' });
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have access to this area' });
  next();
};

/** Partner REST API authentication via X-API-Key (stored hashed with SHA-256). */
export function apiKeyAuth(db) {
  const stmt = db.prepare('SELECT * FROM partners WHERE api_key_hash = ?');
  return (req, res, next) => {
    const key = req.get('X-API-Key');
    if (!key) return res.status(401).json({ error: 'Missing X-API-Key header' });
    const partner = stmt.get(hashKey(key));
    if (!partner) return res.status(401).json({ error: 'Invalid API key' });
    req.partner = partner;
    next();
  };
}
