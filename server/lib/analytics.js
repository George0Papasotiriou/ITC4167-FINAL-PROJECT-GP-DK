import { ACTIONS, CATEGORIES, levelFor } from './catalog.js';
import { denseDaily, futureDays, holt } from './forecast.js';
import { pointsBalance } from './services.js';

const n = (v) => Number(v) || 0;

/** Personal impact for one citizen. */
export function userImpact(db, userId) {
  const points = pointsBalance(db, userId);
  const totals = db.prepare(`SELECT COALESCE(SUM(co2_kg),0) co2, COALESCE(SUM(kg_diverted),0) kg, COUNT(CASE WHEN delta >= 0 AND action IS NOT NULL THEN 1 END) actions FROM points_ledger WHERE user_id = ?`).get(userId);
  const byAction = db.prepare(`SELECT action, COUNT(*) n, SUM(co2_kg) co2, SUM(kg_diverted) kg FROM points_ledger WHERE user_id = ? AND action IS NOT NULL GROUP BY action`).all(userId);
  const byCategory = db.prepare(`SELECT i.category, COUNT(*) n FROM items i WHERE i.user_id = ? AND i.status = 'completed' GROUP BY i.category ORDER BY n DESC`).all(userId);
  const monthly = db.prepare(`SELECT substr(at,1,7) month, SUM(CASE WHEN delta>0 THEN delta ELSE 0 END) points, SUM(co2_kg) co2 FROM points_ledger WHERE user_id = ? GROUP BY month ORDER BY month DESC LIMIT 6`).all(userId).reverse();
  const days = db.prepare(`SELECT DISTINCT substr(at,1,10) d FROM points_ledger WHERE user_id = ? AND delta > 0 ORDER BY d DESC LIMIT 60`).all(userId).map((r) => r.d);
  const scans = n(db.prepare('SELECT COUNT(*) c FROM items WHERE user_id = ?').get(userId).c);

  // streak = consecutive weeks (ending this week) with at least one completed action
  const weeks = new Set(days.map((d) => weekKey(new Date(d + 'T00:00:00Z'))));
  let streak = 0;
  const cursor = new Date();
  while (weeks.has(weekKey(cursor))) { streak++; cursor.setUTCDate(cursor.getUTCDate() - 7); }

  const co2 = Math.round(n(totals.co2) * 10) / 10;
  const kg = Math.round(n(totals.kg) * 10) / 10;
  const actionCount = (a) => n(byAction.find((b) => b.action === a)?.n);
  const badges = [
    { id: 'first-scan', title: 'First Scan', desc: 'Scanned your first item', icon: 'ScanLine', earned: scans >= 1 },
    { id: 'giver', title: 'Big Heart', desc: 'Donated 3 items', icon: 'HeartHandshake', earned: actionCount('donate') >= 3 },
    { id: 'fixer', title: 'Fixer', desc: 'Repaired an item instead of replacing it', icon: 'Wrench', earned: actionCount('repair') >= 1 },
    { id: 'trader', title: 'Circular Trader', desc: 'Sold or swapped an item', icon: 'Repeat', earned: actionCount('sell') + actionCount('reuse') >= 1 },
    { id: 'recycler', title: 'Material Saver', desc: 'Recycled 5 items', icon: 'Recycle', earned: actionCount('recycle') >= 5 },
    { id: '10kg', title: '10 kg Diverted', desc: 'Kept 10 kg out of landfill', icon: 'Weight', earned: kg >= 10 },
    { id: 'co2-50', title: 'Climate Ally', desc: 'Avoided 50 kg CO₂e', icon: 'Leaf', earned: co2 >= 50 },
    { id: 'streak', title: 'On a Roll', desc: '3-week streak', icon: 'Flame', earned: streak >= 3 },
  ];

  // relatable equivalents (indicative): ~0.17 kg CO2e per km in an average petrol car; ~21 kg CO2e absorbed per tree per year
  return {
    points,
    level: levelFor(points),
    co2_kg: co2,
    kg_diverted: kg,
    actions: n(totals.actions),
    scans,
    streak_weeks: streak,
    equivalents: { car_km: Math.round(co2 / 0.17), tree_years: Math.round((co2 / 21) * 10) / 10, phone_charges: Math.round(co2 / 0.008) },
    byAction: Object.keys(ACTIONS).map((a) => ({ action: a, label: ACTIONS[a].label, color: ACTIONS[a].color, n: actionCount(a), co2: Math.round(n(byAction.find((b) => b.action === a)?.co2) * 10) / 10 })),
    byCategory: byCategory.map((r) => ({ category: r.category, label: CATEGORIES[r.category]?.label || r.category, n: n(r.n) })),
    monthly: monthly.map((m) => ({ month: m.month, points: n(m.points), co2: Math.round(n(m.co2) * 10) / 10 })),
    badges,
  };
}

function weekKey(d) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - day);
  return t.toISOString().slice(0, 10);
}

/** Daily volume + Holt forecast for a query of request rows (optionally filtered by partner). */
export function volumeForecast(db, partnerId = null, days = 42) {
  const rows = partnerId
    ? db.prepare(`SELECT substr(created_at,1,10) day, COUNT(*) n FROM requests WHERE partner_id = ? AND created_at >= date('now', ?) GROUP BY day`).all(partnerId, `-${days} days`)
    : db.prepare(`SELECT substr(created_at,1,10) day, COUNT(*) n FROM requests WHERE created_at >= date('now', ?) GROUP BY day`).all(`-${days} days`);
  const series = denseDaily(rows, days);
  const model = holt(series.map((s) => s.n), { horizon: 7 });
  const future = futureDays(7);
  return {
    history: series,
    forecast: future.map((day, i) => ({ day, n: model.forecast[i] })),
    next7: Math.round(model.forecast.reduce((a, b) => a + b, 0)),
    trend: Math.round(model.trend * 100) / 100,
    mae: model.mae,
    method: "Holt's linear exponential smoothing (α=0.4, β=0.2)",
  };
}

/** Partner-side insights: what is in demand, where it comes from. */
export function partnerInsights(db, partnerId) {
  const byCategory = db.prepare(`SELECT i.category, COUNT(*) n FROM requests r JOIN items i ON i.id = r.item_id WHERE r.partner_id = ? GROUP BY i.category ORDER BY n DESC`).all(partnerId);
  const byDistrict = db.prepare(`SELECT u.district, COUNT(*) n FROM requests r JOIN users u ON u.id = r.user_id WHERE r.partner_id = ? GROUP BY u.district ORDER BY n DESC LIMIT 6`).all(partnerId);
  const stats = db.prepare(`SELECT COUNT(*) total, SUM(status='completed') done, SUM(status IN ('requested','accepted','scheduled','in_transit')) open, SUM(status='rejected') rejected, COALESCE(SUM(CASE WHEN status='completed' THEN co2_kg END),0) co2,
      AVG(CASE WHEN status='completed' THEN (julianday(completed_at)-julianday(created_at))*24 END) avg_hours FROM requests WHERE partner_id = ?`).get(partnerId);
  return {
    total: n(stats.total), completed: n(stats.done), open: n(stats.open), rejected: n(stats.rejected),
    co2_kg: Math.round(n(stats.co2) * 10) / 10,
    avg_turnaround_h: Math.round(n(stats.avg_hours) * 10) / 10,
    byCategory: byCategory.map((r) => ({ category: r.category, label: CATEGORIES[r.category]?.label || r.category, n: n(r.n) })),
    byDistrict: byDistrict.map((r) => ({ district: r.district || 'Unknown', n: n(r.n) })),
  };
}

/** Ecosystem-wide KPIs for the municipality/operator console and the public landing page. */
export function ecosystemStats(db) {
  const t = db.prepare(`SELECT COALESCE(SUM(co2_kg),0) co2, COALESCE(SUM(kg_diverted),0) kg, COUNT(CASE WHEN action IS NOT NULL THEN 1 END) actions FROM points_ledger WHERE delta >= 0`).get();
  const users = n(db.prepare("SELECT COUNT(*) c FROM users WHERE role='citizen' AND deleted=0").get().c);
  const partners = n(db.prepare('SELECT COUNT(*) c FROM partners').get().c);
  const items = n(db.prepare('SELECT COUNT(*) c FROM items').get().c);
  const listings = n(db.prepare("SELECT COUNT(*) c FROM listings WHERE status='active'").get().c);
  const open = n(db.prepare("SELECT COUNT(*) c FROM requests WHERE status IN ('requested','accepted','scheduled','in_transit')").get().c);
  const hierarchy = db.prepare(`SELECT action, COUNT(*) n, SUM(kg_diverted) kg FROM points_ledger WHERE action IS NOT NULL AND delta >= 0 GROUP BY action`).all();
  const byCategory = db.prepare(`SELECT i.category, COUNT(*) n, SUM(i.est_weight_kg) kg FROM items i WHERE i.status='completed' GROUP BY i.category ORDER BY n DESC`).all();
  const byDistrict = db.prepare(`SELECT u.district, COUNT(*) n, SUM(l.co2_kg) co2 FROM points_ledger l JOIN users u ON u.id = l.user_id WHERE l.action IS NOT NULL GROUP BY u.district ORDER BY n DESC`).all();
  const reuseShare = hierarchy.length ? hierarchy.filter((h) => h.action !== 'recycle').reduce((a, h) => a + n(h.n), 0) / hierarchy.reduce((a, h) => a + n(h.n), 0) : 0;
  return {
    co2_kg: Math.round(n(t.co2)),
    kg_diverted: Math.round(n(t.kg)),
    actions: n(t.actions),
    citizens: users,
    partners,
    items_scanned: items,
    active_listings: listings,
    open_requests: open,
    reuse_share: Math.round(reuseShare * 100),
    hierarchy: Object.keys(ACTIONS).map((a) => ({ action: a, label: ACTIONS[a].label, color: ACTIONS[a].color, n: n(hierarchy.find((h) => h.action === a)?.n), kg: Math.round(n(hierarchy.find((h) => h.action === a)?.kg)) })),
    byCategory: byCategory.map((r) => ({ category: r.category, label: CATEGORIES[r.category]?.label || r.category, n: n(r.n), kg: Math.round(n(r.kg)) })),
    byDistrict: byDistrict.map((r) => ({ district: r.district || 'Unknown', n: n(r.n), co2: Math.round(n(r.co2)) })),
  };
}

/**
 * Intelligent alerts / anomaly detection.
 * Rules are deliberately simple and explainable so an operator can trust and act on them.
 */
export function alerts(db, partners) {
  const out = [];
  const burst = db.prepare(`SELECT u.id, u.name, COUNT(*) c FROM items i JOIN users u ON u.id = i.user_id WHERE i.created_at >= datetime('now','-1 hour') GROUP BY u.id HAVING c >= 8`).all();
  for (const b of burst) out.push({ id: `burst-${b.id}`, severity: 'high', type: 'anomaly', title: 'Unusual scanning burst', body: `${b.name} created ${b.c} items in the last hour. Possible points farming.`, entity: `user:${b.id}` });

  const fast = db.prepare(`SELECT r.code, p.name FROM requests r JOIN partners p ON p.id = r.partner_id WHERE r.status='completed' AND r.completed_at >= datetime('now','-7 days') AND (julianday(r.completed_at)-julianday(r.created_at))*1440 < 2`).all();
  for (const f of fast) out.push({ id: `fast-${f.code}`, severity: 'medium', type: 'anomaly', title: 'Suspiciously fast completion', body: `${f.code} was completed by ${f.name} less than 2 minutes after it was created.`, entity: `request:${f.code}` });

  // Collusion check: one partner verifying many hand-overs for the same citizen in a week.
  const pair = db.prepare(`SELECT p.name pname, u.id uid, u.name uname, COUNT(*) c FROM requests r JOIN partners p ON p.id = r.partner_id JOIN users u ON u.id = r.user_id WHERE r.status='completed' AND r.verified_at IS NOT NULL AND r.completed_at >= datetime('now','-7 days') GROUP BY r.partner_id, r.user_id HAVING c >= 4`).all();
  for (const x of pair) out.push({ id: `pair-${x.uid}-${x.pname}`, severity: 'high', type: 'anomaly', title: 'Repeated verifications for one citizen', body: `${x.pname} verified ${x.c} hand-overs for ${x.uname} this week. Check for collusion before points are redeemed.`, entity: `user:${x.uid}` });

  // Weight outliers: recorded weight at or near the plausibility ceiling.
  const heavy = db.prepare(`SELECT r.code, r.verified_kg, p.name FROM requests r JOIN partners p ON p.id = r.partner_id WHERE r.status='completed' AND r.verified_kg IS NOT NULL AND r.completed_at >= datetime('now','-7 days') AND r.verified_kg >= 20 ORDER BY r.verified_kg DESC LIMIT 5`).all();
  for (const h of heavy) out.push({ id: `kg-${h.code}`, severity: 'low', type: 'quality', title: 'Unusually heavy drop-off', body: `${h.name} recorded ${h.verified_kg} kg on ${h.code}. Spot-check the weighbridge log.`, entity: `request:${h.code}` });

  // Brute-force check: wrong hand-over codes typed at a partner.
  const bad = db.prepare(`SELECT actor_id, COUNT(*) c FROM audit_log WHERE action = 'pass.bad_code' AND at >= datetime('now','-1 day') GROUP BY actor_id HAVING c >= 5`).all();
  for (const b of bad) out.push({ id: `bad-${b.actor_id}`, severity: 'medium', type: 'anomaly', title: 'Many wrong hand-over codes', body: `${b.c} wrong codes were entered from one partner account in 24 hours.`, entity: `user:${b.actor_id}` });

  const ratio = db.prepare(`SELECT p.name, SUM(r.status='rejected') rej, COUNT(*) tot FROM requests r JOIN partners p ON p.id = r.partner_id WHERE r.created_at >= date('now','-30 days') GROUP BY p.id HAVING tot >= 5 AND rej * 1.0 / tot > 0.3`).all();
  for (const r of ratio) out.push({ id: `rej-${r.name}`, severity: 'medium', type: 'quality', title: 'High rejection rate', body: `${r.name} rejected ${r.rej} of ${r.tot} requests in 30 days. Check their accepted categories.`, entity: 'partner' });

  for (const p of partners) {
    if (p.type === 'courier' || !p.capacity) continue;
    const util = (p.load || 0) / p.capacity;
    if (util >= 0.85) out.push({ id: `cap-${p.id}`, severity: util >= 1 ? 'high' : 'medium', type: 'capacity', title: `${p.name} near capacity`, body: `${p.load}/${p.capacity} open requests (${Math.round(util * 100)}%). New matches are being routed to alternatives.`, entity: `partner:${p.id}` });
    else {
      const fc = volumeForecast(db, p.id, 28);
      if ((p.load || 0) + fc.next7 > p.capacity) out.push({ id: `pred-${p.id}`, severity: 'low', type: 'prediction', title: `Predicted overload: ${p.name}`, body: `Forecast of ${fc.next7} new requests next week would exceed capacity (${p.capacity}). Consider adding collection slots.`, entity: `partner:${p.id}` });
    }
  }
  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
