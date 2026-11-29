/**
 * Request lifecycle shared by the citizen app, the partner portal and the partner REST API.
 *   requested → accepted → (scheduled) → (in_transit) → completed
 *   requested → rejected            any open → cancelled (citizen)
 */
import { tx } from '../db.js';
import { ACTIONS, CATEGORIES } from './catalog.js';
import { publish } from './events.js';
import { audit, credit, notify, notifyPartnerUsers } from './services.js';

export const OPEN = ['requested', 'accepted', 'scheduled', 'in_transit'];
const NEXT = {
  requested: ['accepted', 'rejected', 'cancelled'],
  accepted: ['scheduled', 'in_transit', 'completed', 'cancelled'],
  scheduled: ['in_transit', 'completed', 'cancelled'],
  in_transit: ['completed'],
};

export const STATUS_COPY = {
  requested: { title: 'Request sent', body: 'Waiting for the partner to confirm.' },
  accepted: { title: 'Request accepted', body: 'The partner accepted your request.' },
  scheduled: { title: 'Collection scheduled', body: 'A time slot has been confirmed.' },
  in_transit: { title: 'On its way', body: 'Your item is being collected.' },
  completed: { title: 'Completed: item has a second life!', body: 'Points have been added to your balance.' },
  rejected: { title: 'Request declined', body: 'The partner could not take this item. Try another match.' },
  cancelled: { title: 'Request cancelled', body: 'This request was cancelled.' },
};

export function getRequest(db, id) {
  return db.prepare(`
    SELECT r.*, i.title item_title, i.status item_status, i.category, i.condition, i.est_weight_kg, i.image, i.photo, i.est_value_eur,
           p.name partner_name, p.type partner_type, p.address partner_address, p.lat partner_lat, p.lng partner_lng, p.phone partner_phone,
           c.name courier_name, u.name user_name, u.district user_district
    FROM requests r JOIN items i ON i.id = r.item_id JOIN partners p ON p.id = r.partner_id
    LEFT JOIN partners c ON c.id = r.courier_id JOIN users u ON u.id = r.user_id
    WHERE r.id = ?`).get(id);
}

export function requestEvents(db, id) {
  return db.prepare('SELECT status, note, actor, at FROM request_events WHERE request_id = ? ORDER BY id').all(id);
}

export function transition(db, req, requestId, to, { note = null, actorLabel, slot = null, quote = null, byPartnerId = null, byUserId = null } = {}) {
  const r = db.prepare('SELECT * FROM requests WHERE id = ?').get(requestId);
  if (!r) throw httpError(404, 'Request not found');
  const asCourier = byPartnerId != null && r.partner_id !== byPartnerId && r.courier_id === byPartnerId;
  if (byPartnerId != null && r.partner_id !== byPartnerId && !asCourier) throw httpError(403, 'This request belongs to another partner');
  // The assigned courier may only confirm the pickup; the receiving partner owns every other step.
  if (asCourier && to !== 'in_transit') throw httpError(403, 'Couriers can only mark a pickup as collected');
  if (r.mode !== 'pickup' && to === 'in_transit') throw httpError(409, 'Drop-off requests have no courier collection step');
  if (byUserId != null && r.user_id !== byUserId) throw httpError(403, 'Not your request');
  if (byUserId != null && to !== 'cancelled') throw httpError(403, 'Citizens can only cancel requests');
  if (!(NEXT[r.status] || []).includes(to)) throw httpError(409, `Cannot move a ${r.status} request to ${to}`);

  const result = tx(db, () => {
    const completed = to === 'completed';
    let points = 0;
    let co2 = 0;
    if (completed) {
      const item = db.prepare('SELECT * FROM items WHERE id = ?').get(r.item_id);
      co2 = r.co2_kg;
      points = r.points_awarded;
      credit(db, r.user_id, points, `${ACTIONS[r.action].label}: ${item.title}`, { ref: r.code, co2, kg: item.est_weight_kg, action: r.action });
      db.prepare("UPDATE items SET status = 'completed' WHERE id = ?").run(r.item_id);
    }
    if (to === 'rejected' || to === 'cancelled') db.prepare("UPDATE items SET status = 'draft' WHERE id = ?").run(r.item_id);
    db.prepare(`UPDATE requests SET status = ?, updated_at = datetime('now'), slot = COALESCE(?, slot), quote_eur = COALESCE(?, quote_eur), completed_at = CASE WHEN ? THEN datetime('now') ELSE completed_at END WHERE id = ?`)
      .run(to, slot, quote, completed ? 1 : 0, requestId);
    db.prepare('INSERT INTO request_events (request_id, status, note, actor) VALUES (?,?,?,?)').run(requestId, to, note, actorLabel);
    const copy = STATUS_COPY[to];
    if (r.courier_id && to === 'scheduled') notifyPartnerUsers(db, r.courier_id, { kind: 'request', title: `Pickup scheduled ${r.code}`, body: slot || r.slot || 'Slot confirmed', link: '/partner' });
    if (asCourier) notifyPartnerUsers(db, r.partner_id, { kind: 'info', title: `${r.code} collected by courier`, body: 'The item is on its way to you.', link: '/partner' });
    if (byUserId == null) {
      notify(db, r.user_id, {
        kind: completed ? 'success' : to === 'rejected' ? 'warning' : 'info',
        title: copy.title,
        body: completed ? `+${points} points · ${co2} kg CO₂e avoided. ${note || ''}`.trim() : note || copy.body,
        link: `/requests/${requestId}`,
      });
    } else {
      notifyPartnerUsers(db, r.partner_id, { kind: 'warning', title: `Request ${r.code} cancelled`, body: 'The citizen cancelled this request.', link: '/partner' });
    }
    return { points, co2 };
  });

  audit(db, req, `request.${to}`, 'request', requestId, { from: r.status, to });
  const payload = { id: requestId, code: r.code, status: to, ...result };
  publish(`user:${r.user_id}`, 'request', payload);
  publish(`partner:${r.partner_id}`, 'request', payload);
  if (r.courier_id) publish(`partner:${r.courier_id}`, 'request', payload);
  publish('admin', 'request', payload);
  publish('public', 'stats', {});
  return getRequest(db, requestId);
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export function categoryLabel(key) {
  return CATEGORIES[key]?.label || key;
}
