import { Router } from 'express';
import { requireRole } from '../auth.js';
import { CATEGORIES } from '../lib/catalog.js';
import { partnerInsights, volumeForecast } from '../lib/analytics.js';
import { audit, generateApiKey, hashKey, hydratePartner, partnerLoads } from '../lib/services.js';
import { publish } from '../lib/events.js';
import { requestEvents, transition } from '../lib/workflow.js';

export default function partnerRoutes(db) {
  const r = Router();
  r.use(requireRole('partner'));

  const mine = (req) => {
    const p = db.prepare('SELECT * FROM partners WHERE id = ?').get(req.user.partner_id);
    if (!p) throw Object.assign(new Error('No partner organisation linked to this account'), { status: 404 });
    return p;
  };

  r.get('/overview', (req, res) => {
    const p = mine(req);
    const loads = partnerLoads(db);
    const partner = hydratePartner(p, loads);
    const requests = db.prepare(`SELECT r.*, (r.courier_id = ? AND r.partner_id != ?) as_courier, i.title item_title, i.category, i.condition, i.est_weight_kg, i.image, i.photo, i.est_value_eur, i.notes, u.name user_name, u.district user_district, c.name courier_name, dp.name dest_name, dp.address dest_address
      FROM requests r JOIN items i ON i.id = r.item_id JOIN users u ON u.id = r.user_id LEFT JOIN partners c ON c.id = r.courier_id JOIN partners dp ON dp.id = r.partner_id
      WHERE r.partner_id = ? OR r.courier_id = ? ORDER BY CASE r.status WHEN 'requested' THEN 0 WHEN 'accepted' THEN 1 WHEN 'scheduled' THEN 2 WHEN 'in_transit' THEN 3 ELSE 4 END, r.updated_at DESC LIMIT 80`).all(p.id, p.id, p.id, p.id)
      .map((x) => ({ ...x, user_name: x.user_name.split(' ')[0] + ' ' + (x.user_name.split(' ')[1]?.[0] || '') + '.' }));
    const forecast = volumeForecast(db, p.id, 42);
    const insights = partnerInsights(db, p.id);
    const util = p.capacity ? (partner.load || 0) / p.capacity : 0;
    const alerts = [];
    if (util >= 0.85) alerts.push({ severity: 'high', title: 'You are near capacity', body: `${partner.load}/${p.capacity} open requests. New matches will be routed elsewhere until you free up space.` });
    if ((partner.load || 0) + forecast.next7 > p.capacity) alerts.push({ severity: 'medium', title: 'Busy week ahead', body: `We predict ~${forecast.next7} new requests over the next 7 days. Consider raising capacity or adding slots.` });
    const waiting = requests.filter((x) => x.status === 'requested' && Date.now() - new Date(x.created_at + 'Z').getTime() > 24 * 3600e3).length;
    if (waiting) alerts.push({ severity: 'medium', title: `${waiting} request(s) waiting > 24h`, body: 'Fast responses improve your rating and match score.' });
    res.json({ partner, requests, forecast, insights, alerts, categories: Object.entries(CATEGORIES).map(([k, v]) => ({ key: k, label: v.label })) });
  });

  r.get('/requests/:id', (req, res) => {
    const p = mine(req);
    const row = db.prepare('SELECT * FROM requests WHERE id = ? AND partner_id = ?').get(req.params.id, p.id);
    if (!row) return res.status(404).json({ error: 'Request not found' });
    res.json({ ...row, events: requestEvents(db, row.id) });
  });

  r.post('/requests/:id/status', (req, res) => {
    const p = mine(req);
    const { status, note, slot, quote } = req.body || {};
    const out = transition(db, req, Number(req.params.id), status, { note: note ? String(note).slice(0, 200) : null, slot, quote: quote != null ? Number(quote) : null, actorLabel: p.name, byPartnerId: p.id });
    res.json(out);
  });

  r.patch('/settings', (req, res) => {
    const p = mine(req);
    const { capacity, hours, accepts, description } = req.body || {};
    if (capacity != null) db.prepare('UPDATE partners SET capacity = ? WHERE id = ?').run(Math.max(1, Math.min(1000, Number(capacity) || p.capacity)), p.id);
    if (hours != null) db.prepare('UPDATE partners SET hours = ? WHERE id = ?').run(String(hours).slice(0, 80), p.id);
    if (description != null) db.prepare('UPDATE partners SET description = ? WHERE id = ?').run(String(description).slice(0, 300), p.id);
    if (Array.isArray(accepts)) db.prepare('UPDATE partners SET accepts = ? WHERE id = ?').run(JSON.stringify(accepts.filter((a) => CATEGORIES[a])), p.id);
    audit(db, req, 'partner.settings', 'partner', p.id, { capacity, accepts: Array.isArray(accepts) ? accepts.length : undefined });
    publish('admin', 'partner', { id: p.id });
    const updated = db.prepare('SELECT * FROM partners WHERE id = ?').get(p.id);
    res.json(hydratePartner(updated, partnerLoads(db)));
  });

  // Issue a new API key. The plaintext is shown ONCE; only a SHA-256 hash is stored.
  r.post('/api-key', (req, res) => {
    const p = mine(req);
    const key = generateApiKey();
    db.prepare('UPDATE partners SET api_key_hash = ?, api_key_hint = ? WHERE id = ?').run(hashKey(key), key.slice(-4), p.id);
    audit(db, req, 'partner.api_key_rotated', 'partner', p.id);
    res.json({ api_key: key, hint: key.slice(-4) });
  });

  return r;
}

