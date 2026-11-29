import { Router } from 'express';
import { tx } from '../db.js';
import { requireAuth, requireRole } from '../auth.js';
import { haversineKm } from '../lib/geo.js';
const citizenOnly = requireRole('citizen');
import { CATEGORIES, co2For, pointsFor } from '../lib/catalog.js';
import { audit, credit, newCode, notify } from '../lib/services.js';
import { publish } from '../lib/events.js';

const SELECT = `SELECT l.*, i.title, i.category, i.condition, i.material, i.image, i.photo, i.est_weight_kg, i.notes, u.name seller_name, u.district, u.avatar_hue seller_hue, u.lat seller_lat, u.lng seller_lng
  FROM listings l JOIN items i ON i.id = l.item_id JOIN users u ON u.id = l.seller_id`;

const shape = ({ seller_lat, seller_lng, ...l }, me, origin) => ({
  ...l,
  distance_km: origin?.lat != null && seller_lat != null ? Math.round(haversineKm(origin, { lat: seller_lat, lng: seller_lng }) * 10) / 10 : null,
  bought: l.buyer_id === me,
  seller_name: l.seller_id === me ? 'You' : l.seller_name.split(' ')[0],
  mine: l.seller_id === me,
  co2_kg: co2For(l.category, 'reuse', l.est_weight_kg),
});

export default function marketRoutes(db) {
  const r = Router();

  r.get('/', requireAuth, (req, res) => {
    const { q = '', category = '', kind = '', sort = 'new', mine, bought } = req.query;
    const where = [];
    const args = [];
    if (mine) { where.push('l.seller_id = ?'); args.push(req.user.id); } else if (bought) { where.push('l.buyer_id = ?'); args.push(req.user.id); } else where.push("l.status = 'active'");
    if (category && CATEGORIES[category]) { where.push('i.category = ?'); args.push(category); }
    if (['sale', 'free', 'swap'].includes(kind)) { where.push('l.kind = ?'); args.push(kind); }
    if (q) { where.push('(i.title LIKE ? OR l.description LIKE ?)'); args.push(`%${q}%`, `%${q}%`); }
    const order = sort === 'price' ? 'l.price_eur ASC' : sort === 'popular' ? 'l.views DESC' : 'l.id DESC';
    const rows = db.prepare(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${sort === 'near' ? 400 : 60}`).all(...args).map((l) => shape(l, req.user.id, req.user));
    if (sort === 'near') rows.sort((a, b) => (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9));
    res.json(rows.slice(0, 60));
  });

  r.get('/:id', requireAuth, (req, res) => {
    const l = db.prepare(`${SELECT} WHERE l.id = ?`).get(req.params.id);
    if (!l) return res.status(404).json({ error: 'Listing not found' });
    if (l.seller_id !== req.user.id) db.prepare('UPDATE listings SET views = views + 1 WHERE id = ?').run(l.id);
    res.json(shape(l, req.user.id, req.user));
  });

  r.post('/', citizenOnly, (req, res) => {
    const { item_id, kind = 'sale', price_eur = 0, description = '' } = req.body || {};
    const item = db.prepare('SELECT * FROM items WHERE id = ? AND user_id = ?').get(item_id, req.user.id);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    if (item.status !== 'draft') return res.status(409).json({ error: 'This item already has an active plan' });
    if (!['sale', 'free', 'swap'].includes(kind)) return res.status(400).json({ error: 'Invalid listing type' });
    if (item.hazardous) return res.status(400).json({ error: 'Hazardous items cannot be listed' });
    const price = kind === 'sale' ? Math.max(1, Math.min(5000, Number(price_eur) || 0)) : 0;
    const id = tx(db, () => {
      const info = db.prepare('INSERT INTO listings (item_id, seller_id, kind, price_eur, description) VALUES (?,?,?,?,?)').run(item.id, req.user.id, kind, price, String(description).slice(0, 500));
      db.prepare("UPDATE items SET status='listed', chosen_action=? WHERE id=?").run(kind === 'sale' ? 'sell' : 'reuse', item.id);
      return Number(info.lastInsertRowid);
    });
    audit(db, req, 'listing.create', 'listing', id, { kind, price });
    publish('public', 'listing', { id });
    res.status(201).json(shape(db.prepare(`${SELECT} WHERE l.id = ?`).get(id), req.user.id));
  });

  // Buyer reserves. Payment is SIMULATED (a payment gateway such as Stripe would plug in here).
  r.post('/:id/reserve', citizenOnly, (req, res) => {
    const l = db.prepare(`${SELECT} WHERE l.id = ?`).get(req.params.id);
    if (!l) return res.status(404).json({ error: 'Listing not found' });
    if (l.seller_id === req.user.id) return res.status(400).json({ error: 'You cannot reserve your own listing' });
    if (l.status !== 'active') return res.status(409).json({ error: 'Someone just reserved this. Try another item.' });
    const paymentRef = l.price_eur > 0 ? `PAY-DEMO-${newCode('TX').slice(3)}` : null;
    db.prepare("UPDATE listings SET status='reserved', buyer_id=?, payment_ref=?, updated_at=datetime('now') WHERE id=? AND status='active'").run(req.user.id, paymentRef, l.id);
    notify(db, l.seller_id, { kind: 'request', title: `${l.title} was reserved`, body: `${req.user.name.split(' ')[0]} ${l.price_eur > 0 ? `paid €${l.price_eur} (held in escrow)` : 'wants it'}. Confirm the hand-over when done.`, link: '/marketplace?mine=1' });
    audit(db, req, 'listing.reserve', 'listing', l.id, { paymentRef });
    publish('public', 'listing', { id: l.id });
    res.json({ ok: true, payment_ref: paymentRef, escrow: l.price_eur > 0 });
  });

  // Seller confirms hand-over: escrow released, both parties rewarded.
  r.post('/:id/complete', citizenOnly, (req, res) => {
    const l = db.prepare(`${SELECT} WHERE l.id = ?`).get(req.params.id);
    if (!l || l.seller_id !== req.user.id) return res.status(404).json({ error: 'Listing not found' });
    if (l.status !== 'reserved') return res.status(409).json({ error: 'Only reserved listings can be completed' });
    const action = l.kind === 'sale' ? 'sell' : 'reuse';
    const pts = pointsFor(l.category, action, l.est_weight_kg);
    const co2 = co2For(l.category, action, l.est_weight_kg);
    tx(db, () => {
      db.prepare("UPDATE listings SET status='completed', updated_at=datetime('now') WHERE id=?").run(l.id);
      db.prepare("UPDATE items SET status='completed' WHERE id=?").run(l.item_id);
      credit(db, l.seller_id, pts, `${action === 'sell' ? 'Sold' : 'Gave away'}: ${l.title}`, { ref: `L-${l.id}`, co2, kg: l.est_weight_kg, action });
      credit(db, l.buyer_id, 15, `Chose second-hand: ${l.title}`, { ref: `L-${l.id}` });
    });
    notify(db, l.buyer_id, { kind: 'success', title: 'Hand-over confirmed', body: `Enjoy your ${l.title}! +15 points for choosing second-hand.`, link: '/impact' });
    audit(db, req, 'listing.complete', 'listing', l.id);
    publish('public', 'stats', {});
    res.json({ ok: true, points: pts, co2_kg: co2 });
  });

  r.post('/:id/withdraw', citizenOnly, (req, res) => {
    const l = db.prepare('SELECT * FROM listings WHERE id = ? AND seller_id = ?').get(req.params.id, req.user.id);
    if (!l) return res.status(404).json({ error: 'Listing not found' });
    if (!['active', 'reserved'].includes(l.status)) return res.status(409).json({ error: 'Listing is closed' });
    tx(db, () => {
      db.prepare("UPDATE listings SET status='withdrawn' WHERE id=?").run(l.id);
      db.prepare("UPDATE items SET status='draft' WHERE id=?").run(l.item_id);
    });
    if (l.buyer_id) notify(db, l.buyer_id, { kind: 'warning', title: 'Reservation cancelled', body: 'The seller withdrew the listing. Any payment has been refunded (demo).' });
    audit(db, req, 'listing.withdraw', 'listing', l.id);
    res.json({ ok: true });
  });

  // Buyer changes their mind before hand-over: escrow refunded, listing goes live again.
  r.post('/:id/cancel', citizenOnly, (req, res) => {
    const l = db.prepare(`${SELECT} WHERE l.id = ?`).get(req.params.id);
    if (!l || l.buyer_id !== req.user.id) return res.status(404).json({ error: 'Reservation not found' });
    if (l.status !== 'reserved') return res.status(409).json({ error: 'Only an open reservation can be cancelled' });
    db.prepare("UPDATE listings SET status='active', buyer_id=NULL, payment_ref=NULL, updated_at=datetime('now') WHERE id=?").run(l.id);
    notify(db, l.seller_id, { kind: 'warning', title: `Reservation cancelled: ${l.title}`, body: 'The buyer cancelled; your listing is live again. Any payment was refunded (demo).', link: '/marketplace?mine=1' });
    audit(db, req, 'listing.cancel_reservation', 'listing', l.id);
    publish('public', 'listing', { id: l.id });
    res.json({ ok: true });
  });

  return r;
}
