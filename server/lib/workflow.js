/**
 * Request lifecycle shared by the citizen app, the partner portal and the partner REST API.
 *   requested → accepted → (scheduled) → (in_transit) → completed
 *   requested → rejected            any open → cancelled (citizen)
 */
import { tx } from '../db.js';
import { ACTIONS, CATEGORIES, RULES, co2For, pointsFor, recyclingPoints } from './catalog.js';
import { json } from '../db.js';
import { publish } from './events.js';
import { audit, awardVerified, notify, notifyPartnerUsers } from './services.js';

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

/** The hand-over code proves the citizen was present, so only the citizen who owns the request ever sees it. */
export function getRequest(db, id, { withCode = false } = {}) {
  const row = db.prepare(`
    SELECT r.*, i.title item_title, i.status item_status, i.category, i.condition, i.est_weight_kg, i.image, i.photo, i.est_value_eur,
           p.name partner_name, p.type partner_type, p.address partner_address, p.lat partner_lat, p.lng partner_lng, p.phone partner_phone,
           c.name courier_name, u.name user_name, u.district user_district
    FROM requests r JOIN items i ON i.id = r.item_id JOIN partners p ON p.id = r.partner_id
    LEFT JOIN partners c ON c.id = r.courier_id JOIN users u ON u.id = r.user_id
    WHERE r.id = ?`).get(id);
  if (row && !withCode) delete row.handover_code;
  if (row) row.materials = json(row.materials, null);
  return row;
}

export function requestEvents(db, id) {
  return db.prepare('SELECT status, note, actor, at FROM request_events WHERE request_id = ? ORDER BY id').all(id);
}

const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Check what a partner (or courier) presents at a verification step and work out the verified
 * weight and points. Throws a 4xx error when the evidence is missing or implausible.
 */
export function verifyEvidence(r, item, to, verify, { asCourier }) {
  const v = verify || {};
  const expired = r.expires_at && new Date(r.expires_at.replace(' ', 'T') + 'Z') < new Date();
  if (to === 'in_transit') {
    // The courier must scan the citizen's QR pass (or type its code) at the door.
    if (norm(v.code) !== r.handover_code) throw Object.assign(httpError(422, 'Scan the citizen\'s QR pass or enter its 6-character code to confirm the collection'), { badCode: true });
    return { method: 'qr_pickup' };
  }
  if (to !== 'completed') return null;
  // Drop-off: the receiving partner scans the pass at the counter. Pickup: the courier already did.
  if (r.mode === 'dropoff' && !r.verified_at) {
    if (expired) throw httpError(410, 'This drop-off pass has expired. Ask the citizen to create a new one.');
    if (norm(v.code) !== r.handover_code) throw Object.assign(httpError(422, 'Scan the citizen\'s QR pass or enter its 6-character code to confirm the drop-off'), { badCode: true });
  }
  if (r.mode === 'pickup' && !r.verified_at) throw httpError(409, 'The courier has not confirmed the collection yet');
  const materials = json(r.materials, null);
  if (materials) {
    // Recycling visit: the centre weighs each declared material; points follow the recorded weight.
    const weights = {};
    for (const m of materials) {
      const w = Number(v.weights?.[m]);
      if (!Number.isFinite(w) || w < 0) throw httpError(422, `Record the weight received for ${CATEGORIES[m].label.toLowerCase()} (0 if none)`);
      if (w > RULES.maxRecyclableKg[m]) throw httpError(422, `${w} kg of ${CATEGORIES[m].label.toLowerCase()} is above the ${RULES.maxRecyclableKg[m]} kg limit for one visit. Split it or check the scale.`);
      if (w > 0) weights[m] = Math.round(w * 100) / 100;
    }
    if (!Object.keys(weights).length) throw httpError(422, 'Nothing was weighed. Record at least one material, or reject the drop-off.');
    const out = recyclingPoints(weights);
    return { method: 'qr_weighed', kg: out.kg, points: out.points, co2: out.co2, weights };
  }
  const cat = CATEGORIES[item.category];
  const lo = Math.round(cat.weight * RULES.minItemWeightFactor * 100) / 100;
  const hi = Math.round(cat.weight * RULES.maxItemWeightFactor * 100) / 100;
  let kg;
  if (r.action === 'recycle' || v.weight_kg != null) {
    // Recycling centres must weigh what they receive; other partners may.
    kg = Number(v.weight_kg);
    if (!Number.isFinite(kg) || kg <= 0) throw httpError(422, 'Record the weight received (kg)');
    if (kg < lo || kg > hi) throw httpError(422, `${kg} kg is outside the plausible range for ${cat.label.toLowerCase()} (${lo}–${hi} kg). Check the scale.`);
  } else {
    // No scale reading: use the citizen's estimate, clamped to the category's plausible range.
    kg = Math.min(hi, Math.max(lo, item.est_weight_kg));
  }
  kg = Math.round(kg * 100) / 100;
  return { method: r.mode === 'pickup' ? 'qr_pickup' : v.weight_kg != null || r.action === 'recycle' ? 'qr_weighed' : 'qr_dropoff', kg, points: pointsFor(item.category, r.action, kg), co2: co2For(item.category, r.action, kg) };
}

export function transition(db, req, requestId, to, { note = null, actorLabel, slot = null, quote = null, byPartnerId = null, byUserId = null, verify = null } = {}) {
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
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(r.item_id);
  // Citizens cancelling need no evidence; partners and couriers must present it at the verification steps.
  let evidence = null;
  if (byUserId == null) {
    try { evidence = verifyEvidence(r, item, to, verify, { asCourier }); } catch (e) {
      // Wrong codes are logged so repeated guessing shows up as an admin alert.
      if (e.badCode) audit(db, req, 'pass.bad_code', 'request', requestId, { to });
      throw e;
    }
  }

  const result = tx(db, () => {
    const completed = to === 'completed';
    let points = 0;
    let co2 = 0;
    if (evidence && to === 'in_transit') {
      db.prepare("UPDATE requests SET verified_at = datetime('now'), verified_by = ?, verify_method = ? WHERE id = ?").run(actorLabel, evidence.method, requestId);
    }
    if (completed) {
      co2 = evidence.co2;
      const label = json(r.materials, null) ? `Recycled ${evidence.kg} kg at ${actorLabel}` : `${ACTIONS[r.action].label}: ${item.title}`;
      points = awardVerified(db, r.user_id, evidence.points, label, { ref: r.code, co2, kg: evidence.kg, action: r.action });
      db.prepare(`UPDATE requests SET points_awarded = ?, co2_kg = ?, verified_kg = ?, verify_method = COALESCE(verify_method, ?), verified_by = COALESCE(verified_by, ?), verified_at = COALESCE(verified_at, datetime('now')) WHERE id = ?`)
        .run(points, co2, evidence.kg, evidence.method, actorLabel, requestId);
      if (evidence.weights) db.prepare('UPDATE items SET est_weight_kg = ? WHERE id = ?').run(evidence.kg, r.item_id);
      db.prepare("UPDATE items SET status = 'completed' WHERE id = ?").run(r.item_id);
    }
    if (to === 'rejected' || to === 'cancelled') db.prepare("UPDATE items SET status = 'draft' WHERE id = ?").run(r.item_id);
    db.prepare(`UPDATE requests SET status = ?, updated_at = datetime('now'), slot = COALESCE(?, slot), quote_eur = COALESCE(?, quote_eur), completed_at = CASE WHEN ? THEN datetime('now') ELSE completed_at END WHERE id = ?`)
      .run(to, slot, quote, completed ? 1 : 0, requestId);
    const evNote = note || (evidence?.weights ? `Weighed: ${Object.entries(evidence.weights).map(([m, w]) => `${CATEGORIES[m].label.toLowerCase()} ${w} kg`).join(', ')}` : evidence && to === 'completed' ? `Verified (${evidence.method.replace('qr_', 'QR ')}${evidence.kg ? `, ${evidence.kg} kg` : ''})` : evidence && to === 'in_transit' ? 'Collected: QR pass scanned at the door' : null);
    db.prepare('INSERT INTO request_events (request_id, status, note, actor) VALUES (?,?,?,?)').run(requestId, to, evNote, actorLabel);
    const copy = STATUS_COPY[to];
    if (r.courier_id && to === 'scheduled') notifyPartnerUsers(db, r.courier_id, { kind: 'request', title: `Pickup scheduled ${r.code}`, body: slot || r.slot || 'Slot confirmed', link: '/partner' });
    if (asCourier) notifyPartnerUsers(db, r.partner_id, { kind: 'info', title: `${r.code} collected by courier`, body: 'The item is on its way to you.', link: '/partner' });
    if (byUserId == null) {
      notify(db, r.user_id, {
        kind: completed ? 'success' : to === 'rejected' ? 'warning' : 'info',
        title: copy.title,
        body: completed ? `Verified by ${actorLabel}${evidence?.kg ? ` · ${evidence.kg} kg` : ''}. +${points} points · ${co2} kg CO₂e avoided. ${note || ''}`.trim() : note || copy.body,
        link: `/requests/${requestId}`,
      });
    } else {
      notifyPartnerUsers(db, r.partner_id, { kind: 'warning', title: `Request ${r.code} cancelled`, body: 'The citizen cancelled this request.', link: '/partner' });
    }
    return { points, co2 };
  });
  if (evidence && to === 'completed') audit(db, req, 'reward.verified', 'request', requestId, { method: evidence.method, kg: evidence.kg, points: result.points });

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
