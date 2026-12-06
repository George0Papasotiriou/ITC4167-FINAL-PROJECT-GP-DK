import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { seedIfEmpty } from '../server/seed.js';
import { createApp } from '../server/app.js';
import { recommend } from '../server/lib/engine.js';
import { holt } from '../server/lib/forecast.js';
import { haversineKm, rankPartners } from '../server/lib/geo.js';
import { levelFor, pointsFor, co2For } from '../server/lib/catalog.js';

describe('decision engine (EU waste hierarchy)', () => {
  const partners = [
    { id: 1, name: 'Repair', type: 'repair_shop', lat: 37.98, lng: 23.73, accepts: ['electronics'], capacity: 10, load: 0, rating: 4.8 },
    { id: 2, name: 'Charity', type: 'charity', lat: 37.97, lng: 23.73, accepts: ['electronics', 'clothing'], capacity: 10, load: 0, rating: 4.8 },
    { id: 3, name: 'Recycler', type: 'recycling_center', lat: 37.97, lng: 23.72, accepts: ['electronics', 'plastic', 'batteries', 'clothing'], capacity: 10, load: 0, rating: 4.5 },
  ];
  test('broken repairable electronics → repair ranks first', () => {
    const r = recommend({ category: 'electronics', condition: 'broken', est_weight_kg: 1, est_value_eur: 20, repairable: true }, { partners });
    assert.equal(r.best, 'repair');
  });
  test('good clothing → re-use option (donate/sell/reuse) beats recycling', () => {
    const r = recommend({ category: 'clothing', condition: 'good', est_weight_kg: 0.6, est_value_eur: 10 }, { partners });
    assert.ok(['donate', 'sell', 'reuse'].includes(r.best));
    const recycle = r.options.find((o) => o.action === 'recycle');
    assert.ok(!recycle || recycle.score < r.options[0].score);
  });
  test('packaging can only be recycled or reused, and recycle wins for scrap', () => {
    const r = recommend({ category: 'plastic', condition: 'scrap', est_weight_kg: 0.5 }, { partners });
    assert.equal(r.best, 'recycle');
    assert.ok(r.options.every((o) => ['recycle', 'reuse'].includes(o.action)));
  });
  test('hazardous items are only ever recommended for recycling', () => {
    const r = recommend({ category: 'batteries', condition: 'scrap', est_weight_kg: 0.1, hazardous: true }, { partners });
    assert.deepEqual(r.options.map((o) => o.action), ['recycle']);
  });
  test('every option carries an explanation and factors', () => {
    const r = recommend({ category: 'electronics', condition: 'good', est_value_eur: 90 }, { partners });
    for (const o of r.options) { assert.ok(o.reason.length > 5); assert.ok('feasibility' in o.factors); }
  });
  test('a partner at full capacity is not matched', () => {
    const full = partners.map((p) => (p.id === 1 ? { ...p, load: 10 } : p));
    const r = recommend({ category: 'electronics', condition: 'broken', repairable: true }, { partners: full });
    const repair = r.options.find((o) => o.action === 'repair');
    assert.ok(!repair || repair.partners.every((p) => p.id !== 1));
  });
});

describe('maths helpers', () => {
  test('Holt forecast follows a linear trend', () => {
    const { forecast } = holt([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], { horizon: 3 });
    assert.ok(forecast[0] > 10 && forecast[0] < 12.5, `got ${forecast[0]}`);
    assert.ok(forecast[2] > forecast[0]);
  });
  test('haversine Athens → Piraeus ≈ 9 km', () => {
    const d = haversineKm({ lat: 37.9755, lng: 23.7348 }, { lat: 37.9420, lng: 23.6465 });
    assert.ok(d > 8 && d < 10, `got ${d}`);
  });
  test('closer partner with capacity ranks higher', () => {
    const r = rankPartners([{ id: 1, lat: 38.05, lng: 23.80, capacity: 10, load: 0, rating: 5 }, { id: 2, lat: 37.98, lng: 23.73, capacity: 10, load: 0, rating: 5 }], { lat: 37.98, lng: 23.73 });
    assert.equal(r[0].id, 2);
  });
  test('levels and points', () => {
    assert.equal(levelFor(0).name, 'Seedling');
    assert.equal(levelFor(800).name, 'Sapling');
    assert.ok(pointsFor('electronics', 'donate', 1) > pointsFor('electronics', 'recycle', 1));
    assert.ok(co2For('metal', 'recycle', 1) > co2For('glass', 'recycle', 1));
  });
});

describe('HTTP journey: scan → request → partner completes → points', () => {
  let server, base, db;
  const jar = { citizen: '', partner: '' };
  const call = async (who, method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: jar[who] || '' }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie');
    if (set && who) jar[who] = set.split(';')[0];
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  before(async () => {
    process.env.DEMO_MODE = 'true';
    db = openDb(':memory:');
    seedIfEmpty(db);
    server = createApp(db, { serveClient: false }).listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}/api`;
  });
  after(() => { server.close(); db.close(); });

  test('health + meta', async () => {
    assert.equal((await call(null, 'GET', '/health')).body.status, 'ok');
    const meta = (await call(null, 'GET', '/meta')).body;
    assert.ok(meta.categories.electronics && meta.actions.repair);
  });

  test('protected routes require auth and roles', async () => {
    assert.equal((await call(null, 'GET', '/me/home')).status, 401);
    await call('citizen', 'POST', '/auth/demo', { role: 'citizen' });
    assert.equal((await call('citizen', 'GET', '/admin/overview')).status, 403);
    assert.equal((await call('citizen', 'GET', '/partner/overview')).status, 403);
  });

  test('full lifecycle credits points exactly once on completion', async () => {
    await call('partner', 'POST', '/auth/demo', { role: 'repair' });
    const before = (await call('citizen', 'GET', '/me/impact')).body.points;

    const item = await call('citizen', 'POST', '/items', { title: 'Broken kettle', category: 'appliances', condition: 'broken', est_weight_kg: 1.2, ai_source: 'manual' });
    assert.equal(item.status, 201);
    const repair = item.body.recommendation.options.find((o) => o.action === 'repair');
    assert.ok(repair, 'repair should be an option');
    const partnerId = (await call('partner', 'GET', '/partner/overview')).body.partner.id;

    const req = await call('citizen', 'POST', '/requests', { item_id: item.body.id, action: 'repair', partner_id: partnerId, mode: 'pickup', slot: 'Tomorrow 10:00' });
    assert.equal(req.status, 201);
    assert.equal(req.body.status, 'requested');

    // citizen cannot complete their own request
    assert.equal((await call('citizen', 'POST', `/partner/requests/${req.body.id}/status`, { status: 'completed' })).status, 403);
    // invalid transition rejected
    assert.equal((await call('partner', 'POST', `/partner/requests/${req.body.id}/status`, { status: 'in_transit' })).status, 409);

    for (const status of ['accepted', 'scheduled', 'in_transit', 'completed']) {
      const r = await call('partner', 'POST', `/partner/requests/${req.body.id}/status`, { status, code: status === 'in_transit' ? req.body.handover_code : undefined });
      assert.equal(r.status, 200, `${status}: ${JSON.stringify(r.body)}`);
    }
    // cannot complete twice
    assert.equal((await call('partner', 'POST', `/partner/requests/${req.body.id}/status`, { status: 'completed' })).status, 409);

    const after = (await call('citizen', 'GET', '/me/impact')).body.points;
    const detail = await call('citizen', 'GET', `/requests/${req.body.id}`);
    assert.equal(after - before, detail.body.points_awarded);
    assert.equal(detail.body.handover_code, req.body.handover_code, 'the owner can show their pass again');
    assert.deepEqual(detail.body.events.map((e) => e.status), ['requested', 'accepted', 'scheduled', 'in_transit', 'completed']);
  });

  test('marketplace: list → reserve → hand-over', async () => {
    const seller = 'citizen';
    const item = await call(seller, 'POST', '/items', { title: 'Desk lamp', category: 'furniture', condition: 'good', ai_source: 'manual' });
    const listing = await call(seller, 'POST', '/listings', { item_id: item.body.id, kind: 'sale', price_eur: 12 });
    assert.equal(listing.status, 201);
    const buyer = { partner: '' };
    jar.buyer = '';
    const regRes = await call('buyer', 'POST', '/auth/register', { name: 'Test Buyer', email: `buyer${Date.now()}@example.test`, password: 'longpassword', consents: { terms: true } });
    assert.equal(regRes.status, 201, JSON.stringify(regRes.body));
    void buyer;
    const res = await call('buyer', 'POST', `/listings/${listing.body.id}/reserve`, {});
    assert.equal(res.status, 200);
    assert.ok(res.body.payment_ref.startsWith('PAY-DEMO'));
    assert.equal((await call('buyer', 'POST', `/listings/${listing.body.id}/reserve`, {})).status, 409);
    assert.equal((await call(seller, 'POST', `/listings/${listing.body.id}/complete`, {})).status, 422);
    const done = await call(seller, 'POST', `/listings/${listing.body.id}/complete`, { code: res.body.handover_code });
    assert.equal(done.status, 200);
    assert.ok(done.body.points > 0);
  });

  test('partner REST API with rotated API key', async () => {
    const { api_key } = (await call('partner', 'POST', '/partner/api-key')).body;
    assert.match(api_key, /^rh_live_/);
    const unauth = await fetch(`${base}/v1/partner/requests`);
    assert.equal(unauth.status, 401);
    const ok = await fetch(`${base}/v1/partner/requests`, { headers: { 'X-API-Key': api_key } });
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.ok(Array.isArray(body.data));
    const cap = await fetch(`${base}/v1/partner/capacity`, { method: 'PUT', headers: { 'X-API-Key': api_key, 'Content-Type': 'application/json' }, body: JSON.stringify({ capacity: 33 }) });
    assert.equal((await cap.json()).capacity, 33);
  });

  test('GDPR export contains only the requester’s data; demo erasure blocked', async () => {
    const exp = await call('citizen', 'GET', '/me/export');
    assert.equal(exp.status, 200);
    assert.equal(exp.body.profile.email, 'demo@recyclinghub.app');
    assert.ok(exp.body.items.length > 0);
    assert.equal((await call('citizen', 'DELETE', '/me')).status, 403);
  });

  test('rewards cannot be redeemed without enough points', async () => {
    const { rewards, balance } = (await call('buyer', 'GET', '/rewards')).body;
    const tooExpensive = rewards.find((r) => r.cost > balance);
    assert.equal((await call('buyer', 'POST', `/rewards/${tooExpensive.id}/redeem`)).status, 409);
  });

  test('open data exposes no personal data', async () => {
    const s = await call(null, 'GET', '/v1/open/stats');
    assert.equal(s.status, 200);
    assert.ok(!JSON.stringify(s.body).includes('@'));
  });
});
