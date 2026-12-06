import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { json, tx } from '../db.js';
import { publicUser, requireAuth, requireRole } from '../auth.js';
const citizenOnly = requireRole('citizen');
import crypto from 'node:crypto';
import { ACTIONS, CATEGORIES, CONDITIONS, CONDITION_CHECK, RECYCLABLES, RULES, co2For, conditionFromCheck, handoverCode, isRecyclable, pointsFor } from '../lib/catalog.js';
import { recommend } from '../lib/engine.js';
import { identifyItem, aiEnabled } from '../lib/ai.js';
import { haversineKm, rankPartners } from '../lib/geo.js';
import { userImpact } from '../lib/analytics.js';
import { allPartners, audit, credit, newCode, notifyPartnerUsers, pointsBalance } from '../lib/services.js';
import { publish, subscribe } from '../lib/events.js';
import { getRequest, OPEN, requestEvents, transition } from '../lib/workflow.js';
import { photoFor } from '../../shared/photos.js';
import { resolveLocation } from './auth.js';

const aiLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'Scan limit reached, try again later.' } });

const MAX_IMAGE = 700_000; // ~500 KB jpeg as base64

function itemOut(i) {
  return { ...i, condition_check: json(i.condition_check), repairable: !!i.repairable, hazardous: !!i.hazardous, ai_labels: json(i.ai_labels, []), recommendation: json(i.recommendation) };
}

function validateItem(body, partial = false) {
  const out = {};
  const err = (m) => { throw Object.assign(new Error(m), { status: 400 }); };
  if (!partial || body.title != null) { const t = String(body.title || '').trim(); if (t.length < 2) err('Give the item a short name'); out.title = t.slice(0, 80); }
  if (!partial || body.category != null) {
    if (!CATEGORIES[body.category]) err('Pick a valid category');
    // Everyday recyclables never go through the photo flow: they get a drop-off pass instead.
    if (isRecyclable(body.category)) throw Object.assign(new Error('Bottles, cans, glass, cardboard and batteries need no photo. Get a recycling drop-off pass instead.'), { status: 400, recyclable: true });
    out.category = body.category;
  }
  // Condition always comes from the user, never from the AI: either the three-question check or an explicit choice.
  if (body.condition_check != null) {
    const derived = conditionFromCheck(body.condition_check);
    if (!derived) err('Answer the three condition questions');
    out.condition = derived;
    out.condition_check = JSON.stringify(Object.fromEntries(Object.keys(CONDITION_CHECK).map((k) => [k, body.condition_check[k]])));
  } else if (!partial || body.condition != null) { if (!CONDITIONS[body.condition]) err('Pick a valid condition'); out.condition = body.condition; }
  if (body.material != null) out.material = String(body.material).slice(0, 60);
  if (body.notes != null) out.notes = String(body.notes).slice(0, 300);
  if (body.est_weight_kg != null) out.est_weight_kg = Math.max(0.01, Math.min(500, Number(body.est_weight_kg) || 0.5));
  if (body.est_value_eur != null) out.est_value_eur = Math.max(0, Math.min(10000, Number(body.est_value_eur) || 0));
  if (body.repairable != null) out.repairable = body.repairable ? 1 : 0;
  if (body.hazardous != null) out.hazardous = body.hazardous ? 1 : 0;
  if (!partial) {
    out.est_weight_kg ??= CATEGORIES[out.category].weight;
    out.est_value_eur ??= CATEGORIES[out.category].value;
    out.repairable ??= CATEGORIES[out.category].repairability >= 0.5 ? 1 : 0;
    out.hazardous ??= CATEGORIES[out.category].hazardous ? 1 : 0;
  }
  return out;
}

export default function citizenRoutes(db) {
  const r = Router();

  /* ---------- AI identification ---------- */
  r.post('/ai/identify', citizenOnly, aiLimiter, async (req, res, next) => {
    if (!aiEnabled()) return res.status(501).json({ error: 'Server AI not configured', fallback: 'client' });
    try {
      const result = await identifyItem(req.body?.image);
      audit(db, req, 'ai.identify', 'item', null, { category: result.category, confidence: result.confidence, source: result.source });
      res.json(result);
    } catch (e) {
      console.error('[ai]', e.message);
      if (e.status && e.status < 500 && e.status !== 501) return next(e);
      res.status(502).json({ error: 'AI service unavailable', fallback: 'client' });
    }
  });

  /* ---------- Items ---------- */
  r.post('/items', citizenOnly, (req, res) => {
    const v = validateItem(req.body);
    const image = typeof req.body.image === 'string' && req.body.image.startsWith('data:image/') && req.body.image.length < MAX_IMAGE ? req.body.image : null;
    const rec = recommend({ ...v, repairable: !!v.repairable, hazardous: !!v.hazardous }, { partners: allPartners(db), origin: req.user });
    const src = ['gemini', 'claude', 'mobilenet', 'manual'].includes(req.body.ai_source) ? req.body.ai_source : 'manual';
    const info = db.prepare(`INSERT INTO items (user_id, title, category, material, condition, condition_check, notes, est_weight_kg, est_value_eur, repairable, hazardous, ai_source, ai_confidence, ai_labels, image, recommendation, photo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(req.user.id, v.title, v.category, v.material ?? null, v.condition, v.condition_check ?? null, v.notes ?? null, v.est_weight_kg, v.est_value_eur, v.repairable, v.hazardous, src, Number(req.body.ai_confidence) || null, JSON.stringify((req.body.ai_labels || []).slice(0, 8)), image, JSON.stringify(rec), image ? null : photoFor(v.title, v.category, req.user.id));
    audit(db, req, 'item.create', 'item', info.lastInsertRowid, { category: v.category, source: src });
    publish('admin', 'item', {});
    res.status(201).json(itemOut(db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid)));
  });

  r.patch('/items/:id', citizenOnly, (req, res) => {
    const item = db.prepare('SELECT * FROM items WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    if (item.status !== 'draft') return res.status(409).json({ error: 'This item is already in progress' });
    const v = { ...item, ...validateItem(req.body, true) };
    const rec = recommend({ ...v, repairable: !!v.repairable, hazardous: !!v.hazardous }, { partners: allPartners(db), origin: req.user });
    db.prepare('UPDATE items SET title=?, category=?, condition=?, condition_check=?, material=?, notes=?, est_weight_kg=?, est_value_eur=?, repairable=?, hazardous=?, recommendation=? WHERE id=?')
      .run(v.title, v.category, v.condition, v.condition_check ?? null, v.material, v.notes, v.est_weight_kg, v.est_value_eur, v.repairable, v.hazardous, JSON.stringify(rec), item.id);
    res.json(itemOut(db.prepare('SELECT * FROM items WHERE id = ?').get(item.id)));
  });

  r.get('/items', requireAuth, (req, res) => {
    res.json(db.prepare('SELECT * FROM items WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(req.user.id).map(itemOut));
  });

  r.get('/items/:id', requireAuth, (req, res) => {
    const item = db.prepare('SELECT * FROM items WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    // refresh recommendation for drafts so partner capacity is current
    if (item.status === 'draft') {
      const rec = recommend({ ...item, repairable: !!item.repairable, hazardous: !!item.hazardous }, { partners: allPartners(db), origin: req.user });
      item.recommendation = JSON.stringify(rec);
    }
    res.json(itemOut(item));
  });

  /* ---------- Requests (donate / repair / recycle / sell-to-store) ---------- */
  r.post('/requests', citizenOnly, (req, res) => {
    const { item_id, action, partner_id, mode = 'dropoff', slot = null } = req.body || {};
    const item = db.prepare('SELECT * FROM items WHERE id = ? AND user_id = ?').get(item_id, req.user.id);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    if (item.status !== 'draft') return res.status(409).json({ error: 'This item already has an active plan' });
    if (!ACTIONS[action] || !CATEGORIES[item.category].actions.includes(action)) return res.status(400).json({ error: 'That action is not possible for this item' });
    const partners = allPartners(db);
    const partner = partners.find((p) => p.id === Number(partner_id));
    if (!partner) return res.status(400).json({ error: 'Choose a partner' });
    if (!partner.accepts.includes(item.category)) return res.status(400).json({ error: `${partner.name} does not accept this category` });
    if (partner.load >= partner.capacity) return res.status(409).json({ error: `${partner.name} is at full capacity right now. Pick another match.` });
    if (!['dropoff', 'pickup'].includes(mode)) return res.status(400).json({ error: 'Invalid mode' });

    let courier = null;
    if (mode === 'pickup') {
      courier = rankPartners(partners.filter((p) => p.type === 'courier'), req.user)[0] || null;
      if (!courier || courier.far) return res.status(409).json({ error: 'No courier covers your area yet. Please choose drop-off.' });
    }

    const code = newCode('RH');
    // Points shown here are only an estimate: nothing is credited until the partner verifies the hand-over.
    const points = pointsFor(item.category, action, item.est_weight_kg);
    const co2 = co2For(item.category, action, item.est_weight_kg);
    const expires = mode === 'dropoff' ? new Date(Date.now() + RULES.passValidDays * 864e5).toISOString().slice(0, 19).replace('T', ' ') : null;
    const id = tx(db, () => {
      const info = db.prepare('INSERT INTO requests (code, item_id, user_id, partner_id, courier_id, action, mode, slot, points_awarded, co2_kg, handover_code, expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(code, item.id, req.user.id, partner.id, courier?.id ?? null, action, mode, slot ? String(slot).slice(0, 40) : null, points, co2, handoverCode(crypto.randomBytes), expires);
      db.prepare("UPDATE items SET status = 'in_progress', chosen_action = ? WHERE id = ?").run(action, item.id);
      db.prepare('INSERT INTO request_events (request_id, status, note, actor) VALUES (?,?,?,?)').run(info.lastInsertRowid, 'requested', mode === 'pickup' ? `Pickup requested${courier ? ` via ${courier.name}` : ''}` : 'Drop-off requested', req.user.name);
      return Number(info.lastInsertRowid);
    });
    notifyPartnerUsers(db, partner.id, { kind: 'request', title: `New ${ACTIONS[action].label.toLowerCase()} request`, body: `${item.title} (${CATEGORIES[item.category].label}) from ${req.user.district || 'Athens'}`, link: '/partner' });
    if (courier) {
      notifyPartnerUsers(db, courier.id, { kind: 'request', title: 'New pickup assigned', body: `${item.title} · ${req.user.district || 'Athens'} → ${partner.name}${slot ? ` · ${slot}` : ''}`, link: '/partner' });
      publish(`partner:${courier.id}`, 'request', { id, code, status: 'requested' });
    }
    audit(db, req, 'request.create', 'request', id, { action, partner: partner.id, courier: courier?.id });
    const payload = { id, code, status: 'requested' };
    publish(`partner:${partner.id}`, 'request', payload);
    publish('admin', 'request', payload);
    publish('public', 'stats', {});
    res.status(201).json(getRequest(db, id, { withCode: true }));
  });

  /* ---------- Recycling drop-off pass (everyday recyclables: no photo, no AI) ---------- */
  r.get('/recycle/centres', citizenOnly, (req, res) => {
    const mats = String(req.query.materials || '').split(',').filter(isRecyclable);
    const centres = allPartners(db).filter((p) => p.type === 'recycling_center' && mats.every((m) => p.accepts.includes(m)));
    res.json(rankPartners(centres, req.user).slice(0, 5).map(({ id, name, district, lat, lng, distance_km, hours, accepts, far }) => ({ id, name, district, lat, lng, distance_km, hours, accepts, far: !!far })));
  });

  r.post('/recycle/pass', citizenOnly, (req, res) => {
    const materials = [...new Set((Array.isArray(req.body?.materials) ? req.body.materials : []).filter(isRecyclable))];
    if (!materials.length) return res.status(400).json({ error: 'Pick at least one material' });
    const partner = allPartners(db).find((p) => p.id === Number(req.body?.partner_id));
    if (!partner || partner.type !== 'recycling_center') return res.status(400).json({ error: 'Choose a recycling centre' });
    const missing = materials.filter((m) => !partner.accepts.includes(m));
    if (missing.length) return res.status(400).json({ error: `${partner.name} does not take ${missing.map((m) => CATEGORIES[m].label.toLowerCase()).join(', ')}` });
    // One open pass per citizen per centre: stops people stockpiling codes.
    const dup = db.prepare(`SELECT id FROM requests WHERE user_id = ? AND partner_id = ? AND materials IS NOT NULL AND status IN (${OPEN.map(() => '?').join(',')})`).get(req.user.id, partner.id, ...OPEN);
    if (dup) return res.status(409).json({ error: 'You already have an open pass for this centre', request_id: dup.id });
    const title = `Recycling: ${materials.map((m) => CATEGORIES[m].label).join(', ')}`.slice(0, 80);
    const code = newCode('RH');
    const expires = new Date(Date.now() + RULES.passValidDays * 864e5).toISOString().slice(0, 19).replace('T', ' ');
    const id = tx(db, () => {
      const item = db.prepare("INSERT INTO items (user_id, title, category, condition, est_weight_kg, est_value_eur, repairable, hazardous, ai_source, status, chosen_action) VALUES (?,?,?,?,?,0,0,?,'manual','in_progress','recycle')")
        .run(req.user.id, title, materials[0], 'scrap', 0, materials.includes('batteries') ? 1 : 0);
      const info = db.prepare("INSERT INTO requests (code, item_id, user_id, partner_id, action, mode, points_awarded, co2_kg, handover_code, materials, expires_at) VALUES (?,?,?,?,'recycle','dropoff',0,0,?,?,?)")
        .run(code, item.lastInsertRowid, req.user.id, partner.id, handoverCode(crypto.randomBytes), JSON.stringify(materials), expires);
      db.prepare('INSERT INTO request_events (request_id, status, note, actor) VALUES (?,?,?,?)').run(info.lastInsertRowid, 'requested', 'Recycling drop-off pass issued. Points follow the weight the centre records.', req.user.name);
      return Number(info.lastInsertRowid);
    });
    notifyPartnerUsers(db, partner.id, { kind: 'request', title: 'New recycling drop-off pass', body: `${materials.map((m) => CATEGORIES[m].label).join(', ')} from ${req.user.district || 'Athens'}`, link: '/partner' });
    audit(db, req, 'recycle.pass', 'request', id, { partner: partner.id, materials });
    publish(`partner:${partner.id}`, 'request', { id, code, status: 'requested' });
    publish('admin', 'request', { id, code, status: 'requested' });
    res.status(201).json(getRequest(db, id, { withCode: true }));
  });

  r.get('/requests', requireAuth, (req, res) => {
    const rows = db.prepare(`SELECT r.*, i.title item_title, i.category, i.image, i.photo, p.name partner_name, p.type partner_type FROM requests r JOIN items i ON i.id = r.item_id JOIN partners p ON p.id = r.partner_id WHERE r.user_id = ? ORDER BY r.id DESC LIMIT 100`).all(req.user.id);
    res.json(rows.map(({ handover_code, ...r }) => ({ ...r, materials: json(r.materials) })));
  });

  r.get('/requests/:id', requireAuth, (req, res) => {
    const own = db.prepare('SELECT user_id FROM requests WHERE id = ?').get(req.params.id);
    const row = getRequest(db, req.params.id, { withCode: own?.user_id === req.user.id });
    if (!row || (row.user_id !== req.user.id && req.user.role === 'citizen')) return res.status(404).json({ error: 'Request not found' });
    if (req.user.role === 'partner' && row.partner_id !== req.user.partner_id) return res.status(404).json({ error: 'Request not found' });
    res.json({ ...row, events: requestEvents(db, row.id) });
  });

  r.post('/requests/:id/cancel', citizenOnly, (req, res) => {
    const out = transition(db, req, Number(req.params.id), 'cancelled', { actorLabel: req.user.name, byUserId: req.user.id, note: 'Cancelled by citizen' });
    res.json(out);
  });

  /* ---------- Home, impact, ledger, rewards ---------- */
  r.get('/me/home', requireAuth, (req, res) => {
    const impact = userImpact(db, req.user.id);
    const open = db.prepare(`SELECT r.id, r.code, r.status, r.action, r.mode, r.updated_at, i.title item_title, i.category, p.name partner_name FROM requests r JOIN items i ON i.id=r.item_id JOIN partners p ON p.id=r.partner_id WHERE r.user_id = ? AND r.status IN (${OPEN.map(() => '?').join(',')}) ORDER BY r.updated_at DESC`).all(req.user.id, ...OPEN);
    const drafts = db.prepare("SELECT id, title, category, condition, chosen_action, created_at FROM items WHERE user_id = ? AND status = 'draft' ORDER BY id DESC LIMIT 4").all(req.user.id);
    const fav = db.prepare('SELECT category, COUNT(*) n FROM items WHERE user_id = ? GROUP BY category ORDER BY n DESC LIMIT 1').get(req.user.id);
    const pool = db.prepare(`SELECT l.id, l.kind, l.price_eur, i.title, i.category, i.condition, i.image, i.photo, u.district, u.lat, u.lng FROM listings l JOIN items i ON i.id=l.item_id JOIN users u ON u.id=l.seller_id WHERE l.status='active' AND l.seller_id != ? ORDER BY l.id DESC LIMIT 200`).all(req.user.id);
    // nearest first, then the citizen's favourite category
    const picks = pool.map(({ lat, lng, ...p }) => ({ ...p, distance_km: req.user.lat != null && lat != null ? Math.round(haversineKm(req.user, { lat, lng }) * 10) / 10 : null }))
      .sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9) || (b.category === fav?.category) - (a.category === fav?.category)).slice(0, 6);
    const tips = buildTips(db, req.user, impact, fav);
    res.json({ user: publicUser(req.user), impact, open, drafts, picks, tips });
  });

  r.get('/me/impact', requireAuth, (req, res) => res.json(userImpact(db, req.user.id)));

  r.get('/me/ledger', requireAuth, (req, res) => {
    res.json(db.prepare('SELECT id, delta, reason, ref, co2_kg, action, at FROM points_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(req.user.id));
  });

  r.get('/rewards', requireAuth, (req, res) => {
    const rows = db.prepare('SELECT rw.*, p.name partner_name FROM rewards rw LEFT JOIN partners p ON p.id = rw.partner_id ORDER BY cost').all();
    const mine = db.prepare('SELECT rd.code, rd.at, rw.title, rw.icon FROM redemptions rd JOIN rewards rw ON rw.id = rd.reward_id WHERE rd.user_id = ? ORDER BY rd.id DESC').all(req.user.id);
    res.json({ balance: pointsBalance(db, req.user.id), rewards: rows, redemptions: mine });
  });

  r.post('/rewards/:id/redeem', citizenOnly, (req, res) => {
    const reward = db.prepare('SELECT * FROM rewards WHERE id = ?').get(req.params.id);
    if (!reward) return res.status(404).json({ error: 'Reward not found' });
    if (reward.stock <= 0) return res.status(409).json({ error: 'Out of stock' });
    const balance = pointsBalance(db, req.user.id);
    if (balance < reward.cost) return res.status(409).json({ error: `You need ${reward.cost - balance} more points` });
    const code = newCode('RW');
    tx(db, () => {
      credit(db, req.user.id, -reward.cost, `Redeemed: ${reward.title}`, { ref: code });
      db.prepare('UPDATE rewards SET stock = stock - 1 WHERE id = ?').run(reward.id);
      db.prepare('INSERT INTO redemptions (user_id, reward_id, code) VALUES (?,?,?)').run(req.user.id, reward.id, code);
    });
    audit(db, req, 'reward.redeem', 'reward', reward.id, { cost: reward.cost });
    res.json({ code, balance: pointsBalance(db, req.user.id) });
  });

  r.get('/leaderboard', requireAuth, (req, res) => {
    const rows = db.prepare(`SELECT u.id, u.name, u.district, u.avatar_hue, COALESCE(SUM(CASE WHEN l.delta>0 THEN l.delta END),0) pts, COALESCE(SUM(l.co2_kg),0) co2
      FROM users u LEFT JOIN points_ledger l ON l.user_id = u.id AND l.at >= date('now','-30 days') WHERE u.role='citizen' AND u.deleted=0 GROUP BY u.id ORDER BY pts DESC LIMIT 10`).all();
    // privacy: only first name + initial for others
    res.json(rows.map((u) => ({ ...u, name: u.id === req.user.id ? `${u.name} (you)` : shortName(u.name), me: u.id === req.user.id, co2: Math.round(u.co2) })));
  });

  /* ---------- Notifications ---------- */
  r.get('/notifications', requireAuth, (req, res) => {
    res.json(db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40').all(req.user.id));
  });
  r.post('/notifications/read', requireAuth, (req, res) => {
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.user.id);
    res.json({ ok: true });
  });

  /* ---------- Privacy centre (GDPR) ---------- */
  r.patch('/me', requireAuth, (req, res) => {
    const { name, district, place, lat, lng, consents } = req.body || {};
    if (place || (lat != null && lng != null)) {
      const loc = resolveLocation({ place, lat, lng });
      if (!loc.pilot) return res.status(400).json({ error: 'During the pilot, your area must be inside the Municipality of Athens' });
      db.prepare('UPDATE users SET district = ?, city = ?, lat = ?, lng = ? WHERE id = ?').run(loc.district, loc.city, loc.lat, loc.lng, req.user.id);
    }
    if (name != null && String(name).trim().length >= 2) db.prepare('UPDATE users SET name = ? WHERE id = ?').run(String(name).trim().slice(0, 60), req.user.id);
    if (consents) {
      db.prepare('UPDATE users SET consent_analytics=?, consent_location=?, consent_marketing=? WHERE id=?').run(consents.analytics ? 1 : 0, consents.location ? 1 : 0, consents.marketing ? 1 : 0, req.user.id);
      audit(db, req, 'privacy.consent_update', 'user', req.user.id, consents);
    }
    res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
  });

  r.get('/me/export', requireAuth, (req, res) => {
    const id = req.user.id;
    const data = {
      exported_at: new Date().toISOString(),
      notice: 'Your personal data held by RecyclingHub (GDPR Art. 15 & 20).',
      profile: publicUser(req.user),
      items: db.prepare('SELECT id, title, category, condition, material, est_weight_kg, est_value_eur, ai_source, status, created_at FROM items WHERE user_id = ?').all(id),
      requests: db.prepare('SELECT code, action, mode, status, partner_id, created_at, completed_at FROM requests WHERE user_id = ?').all(id),
      listings: db.prepare('SELECT id, kind, price_eur, status, created_at FROM listings WHERE seller_id = ? OR buyer_id = ?').all(id, id),
      points_ledger: db.prepare('SELECT delta, reason, ref, co2_kg, at FROM points_ledger WHERE user_id = ?').all(id),
      notifications: db.prepare('SELECT title, body, at FROM notifications WHERE user_id = ?').all(id),
      audit_trail: db.prepare('SELECT action, entity, entity_id, at FROM audit_log WHERE actor_id = ?').all(id),
    };
    audit(db, req, 'privacy.export', 'user', id);
    res.setHeader('Content-Disposition', 'attachment; filename="recyclinghub-my-data.json"');
    res.json(data);
  });

  r.delete('/me', requireAuth, (req, res) => {
    if (req.user.is_demo) return res.status(403).json({ error: 'Demo accounts cannot be erased: create your own account to try this.' });
    const id = req.user.id;
    tx(db, () => {
      // Erasure (Art. 17): remove personal data, keep anonymised aggregates for impact statistics.
      db.prepare("UPDATE users SET name='Deleted user', email=?, password_hash='!', lat=NULL, lng=NULL, deleted=1, consent_analytics=0, consent_location=0, consent_marketing=0 WHERE id=?").run(`deleted-${id}@invalid`, id);
      db.prepare('UPDATE items SET image = NULL, notes = NULL WHERE user_id = ?').run(id);
      db.prepare("UPDATE listings SET status='withdrawn' WHERE seller_id = ? AND status='active'").run(id);
      db.prepare('DELETE FROM notifications WHERE user_id = ?').run(id);
    });
    audit(db, req, 'privacy.erase', 'user', id);
    res.clearCookie('rh_session', { path: '/' });
    res.json({ ok: true });
  });

  /* ---------- Live events (SSE) ---------- */
  r.get('/events', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    const keys = ['public'];
    if (req.user) {
      keys.push(`user:${req.user.id}`);
      if (req.user.role === 'partner' && req.user.partner_id) keys.push(`partner:${req.user.partner_id}`);
      if (req.user.role === 'admin') keys.push('admin');
    }
    res.write(`event: hello\ndata: ${JSON.stringify({ channels: keys.length })}\n\n`);
    const unsub = subscribe(keys, res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => { clearInterval(ping); unsub(); });
  });

  return r;
}

function shortName(n) {
  const [a, b] = String(n).split(' ');
  return b ? `${a} ${b[0]}.` : a;
}

/** Personalised, rule-based nudges (the "adaptive interface" layer). */
function buildTips(db, user, impact, fav) {
  const tips = [];
  const lvl = impact.level;
  if (lvl.next) tips.push({ icon: 'TrendingUp', tone: 'green', title: `${lvl.nextMin - impact.points} points to ${lvl.next}`, body: 'Donating or repairing earns the most points: they rank highest in the waste hierarchy.' });
  if (fav && CATEGORIES[fav.category]) {
    const c = CATEGORIES[fav.category];
    tips.push({ icon: c.icon, tone: 'blue', title: `You scan a lot of ${c.label.toLowerCase()}`, body: c.repairability >= 0.6 ? 'These are often repairable: check a repair shop before recycling.' : 'Bundle them into one drop-off to save a trip.' });
  }
  const demand = db.prepare(`SELECT i.category, COUNT(*) n FROM requests r JOIN items i ON i.id = r.item_id WHERE r.action = 'donate' AND r.created_at >= date('now','-14 days') GROUP BY i.category ORDER BY n DESC LIMIT 1`).get();
  if (demand && CATEGORIES[demand.category]) tips.push({ icon: 'HeartHandshake', tone: 'pink', title: `Charities need ${CATEGORIES[demand.category].label.toLowerCase()}`, body: 'Demand is up this fortnight in Athens. Your spare items could help right now.' });
  if (impact.streak_weeks >= 1) tips.push({ icon: 'Flame', tone: 'orange', title: `${impact.streak_weeks}-week streak`, body: 'Complete one action this week to keep it alive.' });
  else tips.push({ icon: 'Flame', tone: 'orange', title: 'Start a streak', body: 'Complete one sustainable action each week to build a streak.' });
  return tips.slice(0, 3);
}
