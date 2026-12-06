import { Router } from 'express';
import { apiKeyAuth } from '../auth.js';
import { ACTIONS, CATEGORIES, CONDITIONS, LEVELS, PARTNER_TYPES, RECYCLABLES, RULES, SCAN_CATEGORIES } from '../lib/catalog.js';
import { ecosystemStats } from '../lib/analytics.js';
import { haversineKm } from '../lib/geo.js';
import { aiEnabled, aiModel } from '../lib/ai.js';
import { recyclingPoints } from '../lib/osm.js';
import { allPartners, audit } from '../lib/services.js';
import { publish } from '../lib/events.js';
import { transition } from '../lib/workflow.js';
import { EXPANSION, PILOT, PILOT_PLACES, placeLabel } from '../../shared/places.js';

export default function openRoutes(db) {
  const r = Router();

  r.get('/health', (_req, res) => res.json({ status: 'ok', service: 'recyclinghub', time: new Date().toISOString() }));

  r.get('/meta', (_req, res) => {
    res.json({
      categories: CATEGORIES, actions: ACTIONS, conditions: CONDITIONS, partnerTypes: PARTNER_TYPES, levels: LEVELS, places: PILOT_PLACES.map((p) => ({ name: p.name, label: placeLabel(p), city: p.city, region: p.region, lat: p.lat, lng: p.lng })),
      scanCategories: SCAN_CATEGORIES, recyclables: RECYCLABLES, rules: RULES,
      pilot: { ...PILOT, expansion: [...new Set(EXPANSION.map((p) => p.city))] },
      ai: { server: aiEnabled(), model: aiEnabled() ? aiModel() : null },
      demo: process.env.DEMO_MODE !== 'false',
    });
  });

  /* ---------- Map data ---------- */
  r.get('/map/partners', (_req, res) => {
    res.json(allPartners(db).map(({ api_key_hint, ...p }) => ({ ...p, utilisation: p.capacity ? Math.round(((p.load || 0) / p.capacity) * 100) : 0 })));
  });
  r.get('/map/osm', async (req, res) => {
    const [lat, lng] = String(req.query.at || '37.98,23.73').split(',').map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return res.status(400).json({ error: 'at=lat,lng required' });
    // Pilot: public recycling points are only loaded inside and around the pilot municipality.
    if (haversineKm({ lat, lng }, PILOT.center) > PILOT.radiusKm * 2) return res.json([]);
    try { res.json(await recyclingPoints(lat, lng)); } catch (e) { res.status(502).json({ error: 'OpenStreetMap is unavailable right now', detail: e.message }); }
  });

  /* ---------- Open data (municipalities, researchers): aggregated, no personal data ---------- */
  r.get('/v1/open/stats', (_req, res) => {
    const s = ecosystemStats(db);
    res.json({ license: 'CC BY 4.0', generated_at: new Date().toISOString(), ...s });
  });
  r.get('/v1/open/partners', (_req, res) => {
    res.json(allPartners(db).map((p) => ({ id: p.id, name: p.name, type: p.type, city: p.city, region: p.region, district: p.district, lat: p.lat, lng: p.lng, accepts: p.accepts, hours: p.hours })));
  });

  /* ---------- Partner integration API (X-API-Key) ---------- */
  const key = apiKeyAuth(db);
  r.get('/v1/partner/requests', key, (req, res) => {
    const status = req.query.status;
    const rows = db.prepare(`SELECT r.id, r.code, r.action, r.mode, r.slot, r.status, r.created_at, r.updated_at, i.title item, i.category, i.condition, i.est_weight_kg
      FROM requests r JOIN items i ON i.id = r.item_id WHERE r.partner_id = ? ${status ? 'AND r.status = ?' : ''} ORDER BY r.id DESC LIMIT 200`)
      .all(...(status ? [req.partner.id, status] : [req.partner.id]));
    res.json({ partner: { id: req.partner.id, name: req.partner.name }, count: rows.length, data: rows });
  });
  r.patch('/v1/partner/requests/:id', key, (req, res) => {
    const { status, note, slot, code, weight_kg, weights } = req.body || {};
    // Completing needs the same evidence as the portal: the citizen's pass code and, for recycling, the recorded weight.
    const out = transition(db, req, Number(req.params.id), status, { note: note || 'Updated via partner API', slot, actorLabel: `${req.partner.name} (API)`, byPartnerId: req.partner.id, verify: { code, weight_kg, weights } });
    res.json({ id: out.id, code: out.code, status: out.status, updated_at: out.updated_at });
  });
  r.put('/v1/partner/capacity', key, (req, res) => {
    const capacity = Number(req.body?.capacity);
    if (!Number.isFinite(capacity) || capacity < 1) return res.status(400).json({ error: 'capacity must be a positive integer' });
    db.prepare('UPDATE partners SET capacity = ? WHERE id = ?').run(Math.round(capacity), req.partner.id);
    audit(db, req, 'api.capacity', 'partner', req.partner.id, { capacity });
    publish('admin', 'partner', { id: req.partner.id });
    res.json({ id: req.partner.id, capacity: Math.round(capacity) });
  });

  r.get('/openapi.json', (req, res) => res.json(openapi(`${req.protocol}://${req.get('host')}`)));

  return r;
}

function openapi(server) {
  const err = { description: 'Error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
  return {
    openapi: '3.0.3',
    info: { title: 'RecyclingHub Ecosystem API', version: '1.0.0', description: 'Partner integration and open-data API of the RecyclingHub circular-economy ecosystem. Partner endpoints require an API key issued in the Partner Portal.' },
    servers: [{ url: `${server}/api` }],
    components: {
      securitySchemes: { ApiKey: { type: 'apiKey', in: 'header', name: 'X-API-Key' } },
      schemas: {
        Error: { type: 'object', properties: { error: { type: 'string' } } },
        Request: { type: 'object', properties: { id: { type: 'integer' }, code: { type: 'string', example: 'RH-3F9A1C' }, action: { type: 'string', enum: ['donate', 'repair', 'recycle', 'sell'] }, mode: { type: 'string', enum: ['dropoff', 'pickup'] }, status: { type: 'string', enum: ['requested', 'accepted', 'scheduled', 'in_transit', 'completed', 'rejected', 'cancelled'] }, item: { type: 'string' }, category: { type: 'string' }, condition: { type: 'string' }, est_weight_kg: { type: 'number' } } },
      },
    },
    paths: {
      '/v1/partner/requests': { get: { tags: ['Partner'], summary: 'List requests routed to your organisation', security: [{ ApiKey: [] }], parameters: [{ name: 'status', in: 'query', schema: { type: 'string' } }], responses: { 200: { description: 'Requests', content: { 'application/json': { schema: { type: 'object', properties: { count: { type: 'integer' }, data: { type: 'array', items: { $ref: '#/components/schemas/Request' } } } } } } }, 401: err } } },
      '/v1/partner/requests/{id}': { patch: { tags: ['Partner'], summary: 'Advance a request through its lifecycle', description: 'requested → accepted → scheduled → in_transit → completed (or rejected). Points are only credited on a verified completion: send the 6-character code from the citizen QR pass (drop-offs) and, for recycling, the weight received (weight_kg for an item, weights per material for a recycling visit).', security: [{ ApiKey: [] }], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['status'], properties: { status: { type: 'string' }, note: { type: 'string' }, slot: { type: 'string' }, code: { type: 'string', description: 'Code from the citizen QR pass (required to complete a drop-off)', example: 'K7M2QX' }, weight_kg: { type: 'number', description: 'Weight received for an item (required for recycling)' }, weights: { type: 'object', additionalProperties: { type: 'number' }, description: 'kg received per material for a recycling visit', example: { plastic: 1.4, glass: 3.2 } } } } } } }, responses: { 200: { description: 'Updated' }, 401: err, 403: err, 409: err, 410: err, 422: err } } },
      '/v1/partner/capacity': { put: { tags: ['Partner'], summary: 'Publish your current weekly capacity', security: [{ ApiKey: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { capacity: { type: 'integer', example: 50 } } } } } }, responses: { 200: { description: 'Updated' }, 400: err, 401: err } } },
      '/v1/open/stats': { get: { tags: ['Open data'], summary: 'Aggregated ecosystem impact (no personal data)', responses: { 200: { description: 'Stats' } } } },
      '/v1/open/partners': { get: { tags: ['Open data'], summary: 'Public directory of partner organisations', responses: { 200: { description: 'Partners' } } } },
      '/health': { get: { tags: ['Ops'], summary: 'Health check', responses: { 200: { description: 'OK' } } } },
    },
  };
}
