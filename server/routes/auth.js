import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import QRCode from 'qrcode';
import { clearSession, issueMfaChallenge, issueSession, publicUser, readMfaChallenge, requireAuth } from '../auth.js';
import { audit, credit, notify } from '../lib/services.js';
import { decrypt, encrypt, generateSecret, otpauthUri, recoveryCodes, verifyTotp } from '../lib/totp.js';
import { PILOT, inPilot, nearestPlace, placeByName } from '../../shared/places.js';

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts, try again in a few minutes.' } });
const mfaLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many codes tried. Wait a few minutes.' } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Resolve a home location from a chosen place or an approximate (rounded) GPS fix. */
export function resolveLocation({ place, lat, lng }) {
  const has = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  if (has(lat) && has(lng)) {
    // privacy: round to ~1 km before storing
    const rl = Math.round(Number(lat) * 100) / 100;
    const rg = Math.round(Number(lng) * 100) / 100;
    const p = nearestPlace(rl, rg);
    return { district: p.name, city: p.city, lat: rl, lng: rg, pilot: inPilot(p) };
  }
  const p = placeByName(place) || placeByName('Pangrati');
  return { district: p.name, city: p.city, lat: p.lat, lng: p.lng, pilot: inPilot(p) };
}

export default function authRoutes(db) {
  const r = Router();
  const byId = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);

  r.post('/register', limiter, (req, res) => {
    const { name, email, password, place, lat, lng, consents = {} } = req.body || {};
    if (!name || String(name).trim().length < 2) return res.status(400).json({ error: 'Please enter your name' });
    if (!EMAIL.test(email || '')) return res.status(400).json({ error: 'Please enter a valid email' });
    if (!password || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (!consents.terms) return res.status(400).json({ error: 'Please accept the terms and privacy notice' });
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase())) return res.status(409).json({ error: 'An account with this email already exists' });
    const loc = resolveLocation({ place, lat: consents.location ? lat : undefined, lng: consents.location ? lng : undefined });
    // Pilot scope: only residents of the pilot municipality can open an account; others join the waitlist.
    if (!loc.pilot) {
      db.prepare('INSERT OR IGNORE INTO waitlist (email, place, city) VALUES (?,?,?)').run(String(email).toLowerCase(), loc.district, loc.city);
      audit(db, req, 'auth.waitlist', 'waitlist', null, { city: loc.city });
      return res.status(403).json({ error: `RecyclingHub is in its pilot phase in the ${PILOT.name}. We added you to the waitlist for ${loc.city}.`, waitlisted: true, city: loc.city });
    }
    const info = db.prepare(`INSERT INTO users (name, email, password_hash, role, district, city, lat, lng, avatar_hue, consent_analytics, consent_location, consent_marketing) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(String(name).trim().slice(0, 60), email.toLowerCase(), bcrypt.hashSync(password, 10), 'citizen', loc.district, loc.city, loc.lat, loc.lng, Math.floor(Math.random() * 360), consents.analytics ? 1 : 0, consents.location ? 1 : 0, consents.marketing ? 1 : 0);
    const user = byId(info.lastInsertRowid);
    credit(db, user.id, 25, 'Welcome bonus');
    notify(db, user.id, { kind: 'success', title: 'Welcome to RecyclingHub', body: 'Scan your first unwanted item to discover its second life.', link: '/scan' });
    req.user = user;
    audit(db, req, 'auth.register', 'user', user.id, { city: loc.city });
    issueSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  });

  r.post('/login', limiter, (req, res) => {
    const { email, password } = req.body || {};
    const user = db.prepare('SELECT * FROM users WHERE email = ? AND deleted = 0').get(String(email || '').toLowerCase());
    if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
      audit(db, req, 'auth.login_failed', 'user', null, { email: String(email || '').slice(0, 80) });
      return res.status(401).json({ error: 'Incorrect email or password' });
    }
    if (user.mfa_enabled) {
      audit(db, { ...req, user }, 'auth.mfa_challenge', 'user', user.id);
      return res.json({ mfa_required: true, mfa_token: issueMfaChallenge(user), hint: user.email.replace(/^(.).*(@.*)$/, '$1•••$2') });
    }
    req.user = user;
    audit(db, req, 'auth.login', 'user', user.id);
    issueSession(res, user);
    res.json({ user: publicUser(user) });
  });

  // Second factor: a 6-digit TOTP code or a one-time recovery code.
  r.post('/mfa/verify', mfaLimiter, (req, res) => {
    let uid;
    try { uid = readMfaChallenge(req.body?.mfa_token); } catch { return res.status(401).json({ error: 'Your sign-in session expired. Enter your password again.' }); }
    const user = byId(uid);
    if (!user?.mfa_enabled) return res.status(400).json({ error: '2FA is not enabled for this account' });
    const code = String(req.body?.code || '').trim().toUpperCase();
    req.user = user;
    if (/^[0-9A-F]{4}-?[0-9A-F]{4}$/.test(code) && !/^\d{6}$/.test(code)) {
      const norm = code.includes('-') ? code : `${code.slice(0, 4)}-${code.slice(4)}`;
      const hashes = JSON.parse(user.mfa_recovery || '[]');
      const idx = hashes.findIndex((h) => bcrypt.compareSync(norm, h));
      if (idx < 0) { audit(db, req, 'auth.mfa_failed', 'user', user.id, { kind: 'recovery' }); return res.status(401).json({ error: 'That recovery code is not valid' }); }
      hashes.splice(idx, 1);
      db.prepare('UPDATE users SET mfa_recovery = ? WHERE id = ?').run(JSON.stringify(hashes), user.id);
      audit(db, req, 'auth.mfa_recovery_used', 'user', user.id, { left: hashes.length });
      issueSession(res, user);
      return res.json({ user: publicUser(user), recovery_left: hashes.length });
    }
    const step = verifyTotp(decrypt(user.mfa_secret), code, { lastStep: user.mfa_last_step });
    if (step == null) { audit(db, req, 'auth.mfa_failed', 'user', user.id, { kind: 'totp' }); return res.status(401).json({ error: 'That code didn’t match. Check your authenticator and try again.' }); }
    db.prepare('UPDATE users SET mfa_last_step = ? WHERE id = ?').run(step, user.id);
    audit(db, req, 'auth.login', 'user', user.id, { mfa: true });
    issueSession(res, user);
    res.json({ user: publicUser(user) });
  });

  r.get('/mfa/status', requireAuth, (req, res) => {
    res.json({ enabled: !!req.user.mfa_enabled, recovery_left: JSON.parse(req.user.mfa_recovery || '[]').length });
  });

  r.post('/mfa/setup', requireAuth, async (req, res) => {
    if (req.user.mfa_enabled) return res.status(409).json({ error: '2FA is already on' });
    const secret = generateSecret();
    db.prepare('UPDATE users SET mfa_pending = ? WHERE id = ?').run(encrypt(secret), req.user.id);
    const uri = otpauthUri(secret, req.user.email);
    const qr = await QRCode.toDataURL(uri, { margin: 1, width: 260, color: { dark: '#16150F', light: '#FBF8F2' } });
    res.json({ secret: secret.match(/.{1,4}/g).join(' '), otpauth: uri, qr });
  });

  r.post('/mfa/enable', requireAuth, mfaLimiter, (req, res) => {
    const pending = req.user.mfa_pending;
    if (!pending) return res.status(400).json({ error: 'Start the setup first' });
    const secret = decrypt(pending);
    const step = verifyTotp(secret, req.body?.code);
    if (step == null) return res.status(401).json({ error: 'That code didn’t match. Wait for a fresh code and try again.' });
    const codes = recoveryCodes();
    db.prepare('UPDATE users SET mfa_enabled = 1, mfa_secret = ?, mfa_pending = NULL, mfa_last_step = ?, mfa_recovery = ? WHERE id = ?')
      .run(encrypt(secret), step, JSON.stringify(codes.map((c) => bcrypt.hashSync(c, 8))), req.user.id);
    audit(db, req, 'auth.mfa_enabled', 'user', req.user.id);
    notify(db, req.user.id, { kind: 'success', title: 'Two-factor authentication is on', body: 'Your account now needs a code from your authenticator app to sign in.' });
    res.json({ enabled: true, recovery_codes: codes });
  });

  r.post('/mfa/disable', requireAuth, mfaLimiter, (req, res) => {
    if (!req.user.mfa_enabled) return res.status(400).json({ error: '2FA is not on' });
    const step = verifyTotp(decrypt(req.user.mfa_secret), req.body?.code, { lastStep: req.user.mfa_last_step });
    if (step == null) return res.status(401).json({ error: 'Enter a current code from your authenticator to turn 2FA off' });
    db.prepare('UPDATE users SET mfa_enabled = 0, mfa_secret = NULL, mfa_pending = NULL, mfa_last_step = -1, mfa_recovery = NULL WHERE id = ?').run(req.user.id);
    audit(db, req, 'auth.mfa_disabled', 'user', req.user.id);
    res.json({ enabled: false });
  });

  // One-click demo access for presentations (skips 2FA so a class demo never blocks). Disable with DEMO_MODE=false.
  r.post('/demo', limiter, (req, res) => {
    if (process.env.DEMO_MODE === 'false') return res.status(403).json({ error: 'Demo mode is disabled' });
    const role = ['citizen', 'partner', 'repair', 'courier', 'admin'].includes(req.body?.role) ? req.body.role : 'citizen';
    const email = { citizen: 'demo@recyclinghub.app', partner: 'partner@recyclinghub.app', repair: 'repair@recyclinghub.app', admin: 'operator@recyclinghub.app' }[role];
    const user = role === 'courier'
      ? db.prepare("SELECT u.* FROM users u JOIN partners p ON p.id = u.partner_id WHERE p.name = 'GreenWheels Collections' LIMIT 1").get()
      : db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) return res.status(404).json({ error: 'Demo user missing' });
    req.user = user;
    audit(db, req, 'auth.demo_login', 'user', user.id, { role });
    issueSession(res, user);
    res.json({ user: publicUser(user) });
  });

  r.post('/logout', (req, res) => {
    if (req.user) audit(db, req, 'auth.logout', 'user', req.user.id);
    clearSession(res);
    res.json({ ok: true });
  });

  r.get('/me', (req, res) => res.json({ user: publicUser(req.user) || null }));

  return r;
}
