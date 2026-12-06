/** Cross-cutting services: audit log, notifications, points ledger, partner loads. */
import crypto from 'node:crypto';
import { json } from '../db.js';
import { publish } from './events.js';
import { levelFor, RULES } from './catalog.js';

export function audit(db, req, action, entity, entityId, meta) {
  const actor = req?.user;
  db.prepare('INSERT INTO audit_log (actor_id, actor_label, action, entity, entity_id, ip, meta) VALUES (?,?,?,?,?,?,?)').run(
    actor?.id ?? null,
    actor ? `${actor.name} (${actor.role})` : req?.partner ? `API: ${req.partner.name}` : 'system',
    action,
    entity ?? null,
    entityId != null ? String(entityId) : null,
    req?.ip ?? null,
    meta ? JSON.stringify(meta) : null,
  );
  publish('admin', 'audit', { action, entity });
}

export function notify(db, userId, { kind = 'info', title, body = '', link = null }) {
  const r = db.prepare('INSERT INTO notifications (user_id, kind, title, body, link) VALUES (?,?,?,?,?)').run(userId, kind, title, body, link);
  const n = { id: Number(r.lastInsertRowid), kind, title, body, link, read: 0, at: new Date().toISOString() };
  publish(`user:${userId}`, 'notification', n);
  return n;
}

export function notifyPartnerUsers(db, partnerId, payload) {
  for (const u of db.prepare('SELECT id FROM users WHERE partner_id = ? AND deleted = 0').all(partnerId)) notify(db, u.id, payload);
}

export function pointsBalance(db, userId) {
  return Number(db.prepare('SELECT COALESCE(SUM(delta),0) AS p FROM points_ledger WHERE user_id = ?').get(userId).p);
}

export function credit(db, userId, delta, reason, { ref = null, co2 = 0, kg = 0, action = null } = {}) {
  const before = pointsBalance(db, userId);
  db.prepare('INSERT INTO points_ledger (user_id, delta, reason, ref, co2_kg, kg_diverted, action) VALUES (?,?,?,?,?,?,?)').run(userId, delta, reason, ref, co2, kg, action);
  const after = before + delta;
  const lvBefore = levelFor(before);
  const lvAfter = levelFor(after);
  publish(`user:${userId}`, 'points', { delta, balance: after, reason, levelUp: lvAfter.index > lvBefore.index ? lvAfter.name : null });
  if (lvAfter.index > lvBefore.index) {
    notify(db, userId, { kind: 'level', title: `Level up: ${lvAfter.name}!`, body: `You reached ${lvAfter.name}. Keep giving items a second life.`, link: '/impact' });
  }
  return after;
}

/** Points already earned today from verified actions (welcome bonus and redemptions excluded). */
export function pointsToday(db, userId) {
  return Number(db.prepare("SELECT COALESCE(SUM(delta),0) p FROM points_ledger WHERE user_id = ? AND delta > 0 AND action IS NOT NULL AND date(at) = date('now')").get(userId).p);
}

/**
 * Credit points for a VERIFIED action, applying the daily cap. Impact (CO2e, kg) is always
 * recorded in full; only the points are capped. Returns the points actually awarded.
 */
export function awardVerified(db, userId, points, reason, { ref, co2 = 0, kg = 0, action }) {
  const room = Math.max(0, RULES.dailyPointsCap - pointsToday(db, userId));
  const awarded = Math.min(points, room);
  credit(db, userId, awarded, awarded < points ? `${reason} (daily points cap reached)` : reason, { ref, co2, kg, action });
  return awarded;
}

/** Open (non-terminal) requests per partner = current load. */
export function partnerLoads(db) {
  const rows = db.prepare(`SELECT partner_id, COUNT(*) n FROM requests WHERE status IN ('requested','accepted','scheduled','in_transit') GROUP BY partner_id`).all();
  return new Map(rows.map((r) => [r.partner_id, Number(r.n)]));
}

export function allPartners(db) {
  const loads = partnerLoads(db);
  return db.prepare('SELECT * FROM partners').all().map((p) => hydratePartner(p, loads));
}

export function hydratePartner(p, loads) {
  const { api_key_hash, ...rest } = p;
  return { ...rest, accepts: json(p.accepts, []), load: loads ? loads.get(p.id) || 0 : undefined, has_api_key: !!api_key_hash };
}

export function newCode(prefix) {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function hashKey(key) {
  return crypto.createHash('sha256').update(key).digest('hex');
}

export function generateApiKey() {
  return `rh_live_${crypto.randomBytes(18).toString('base64url')}`;
}
