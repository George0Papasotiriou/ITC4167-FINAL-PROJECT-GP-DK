/**
 * Verified rewards and anti-gaming (professor's feedback): points are only written when a partner
 * confirms the action, recyclables are weighed, and the usual ways of farming points are closed.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { seedIfEmpty } from '../server/seed.js';
import { createApp } from '../server/app.js';
import { RULES, recyclingPoints } from '../server/lib/catalog.js';
import { alerts } from '../server/lib/analytics.js';
import { allPartners } from '../server/lib/services.js';

let server, base, db;
const jar = {};
async function call(who, method, url, body, headers = {}) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(jar[who] ? { Cookie: jar[who] } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const set = res.headers.get('set-cookie');
  if (set && who) jar[who] = set.split(';')[0];
  const t = await res.text();
  return { status: res.status, body: t ? JSON.parse(t) : null };
}
const points = async (who) => (await call(who, 'GET', '/me/impact')).body.points;

before(async () => {
  process.env.DEMO_MODE = 'true';
  db = openDb(':memory:');
  seedIfEmpty(db);
  server = createApp(db, { serveClient: false }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  await call('centre', 'POST', '/auth/demo', { role: 'partner' }); // Athens Central Recycling Centre
  await call('repair', 'POST', '/auth/demo', { role: 'repair' });
  await call('zoe', 'POST', '/auth/register', { name: 'Zoe Tester', email: `zoe${Date.now()}@example.test`, password: 'longpassword1', place: 'Gazi', consents: { terms: true } });
});
after(() => { server.close(); db.close(); });

describe('recycling drop-off pass: no photo, weighed at the centre', () => {
  let pass, centre;
  test('citizen picks materials and a centre that takes all of them', async () => {
    const list = (await call('zoe', 'GET', '/recycle/centres?materials=glass,plastic')).body;
    assert.ok(list.length > 0);
    assert.ok(list.every((c) => c.accepts.includes('glass') && c.accepts.includes('plastic')));
    centre = list.find((c) => c.name === 'Athens Central Recycling Centre');
    assert.ok(centre);
    assert.equal((await call('zoe', 'POST', '/recycle/pass', { materials: [], partner_id: centre.id })).status, 400);
    const repairShop = allPartners(db).find((p) => p.type === 'repair_shop');
    assert.equal((await call('zoe', 'POST', '/recycle/pass', { materials: ['glass'], partner_id: repairShop.id })).status, 400, 'only recycling centres');
    const r = await call('zoe', 'POST', '/recycle/pass', { materials: ['glass', 'plastic'], partner_id: centre.id });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    pass = r.body;
    assert.deepEqual(pass.materials, ['glass', 'plastic']);
    assert.match(pass.handover_code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal(pass.points_awarded, 0, 'no points promised up front');
    assert.ok(pass.expires_at);
    assert.equal((await call('zoe', 'POST', '/recycle/pass', { materials: ['glass'], partner_id: centre.id })).status, 409, 'one open pass per centre');
  });

  test('partners never see the code; a wrong code is logged', async () => {
    const inbox = (await call('centre', 'GET', '/partner/overview')).body.requests;
    const row = inbox.find((x) => x.id === pass.id);
    assert.ok(row);
    assert.equal(row.handover_code, undefined);
    assert.equal((await call('centre', 'GET', `/partner/requests/${pass.id}`)).body.handover_code, undefined);
    assert.equal((await call('centre', 'GET', '/partner/passes/ZZZZZZ')).status, 404);
    assert.equal((await call('repair', 'GET', `/partner/passes/${pass.handover_code}`)).status, 404, 'another partner cannot look it up');
    assert.ok(db.prepare("SELECT COUNT(*) c FROM audit_log WHERE action = 'pass.bad_code'").get().c >= 2);
  });

  test('the centre scans the pass and must record plausible weights', async () => {
    const look = (await call('centre', 'GET', `/partner/passes/RH:${pass.handover_code}`)).body;
    assert.equal(look.role, 'receiver');
    assert.equal(look.needs_weight, true);
    assert.equal(look.request.handover_code, undefined);
    const confirm = (body) => call('centre', 'POST', `/partner/passes/${pass.handover_code}/confirm`, body);
    assert.equal((await confirm({})).status, 422, 'weights required');
    assert.equal((await confirm({ weights: { glass: 0, plastic: 0 } })).status, 422, 'nothing weighed');
    assert.equal((await confirm({ weights: { glass: RULES.maxRecyclableKg.glass + 1, plastic: 1 } })).status, 422, 'above the per-visit limit');
    const before = await points('zoe');
    const ok = await confirm({ weights: { glass: 3.2, plastic: 1.4 } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const expected = recyclingPoints({ glass: 3.2, plastic: 1.4 });
    assert.equal(ok.body.status, 'completed');
    assert.equal(ok.body.verified_kg, expected.kg);
    assert.equal(ok.body.verify_method, 'qr_weighed');
    assert.equal(ok.body.verified_by, 'Athens Central Recycling Centre');
    assert.equal((await points('zoe')) - before, expected.points, 'points follow the recorded weight');
    assert.equal((await confirm({ weights: { glass: 1 } })).status, 409, 'a pass works once');
    const ledger = (await call('zoe', 'GET', '/me/ledger')).body[0];
    assert.match(ledger.reason, /Recycled 4.6 kg at Athens Central/);
  });
});

describe('item hand-overs: code, weight bounds, expiry, daily cap', () => {
  const itemReq = async (title, category, action, partnerName, extra = {}) => {
    const it = (await call('zoe', 'POST', '/items', { title, category, condition: 'broken', ai_source: 'manual', ...extra })).body;
    const p = allPartners(db).find((x) => x.name === partnerName);
    const r = await call('zoe', 'POST', '/requests', { item_id: it.id, action, partner_id: p.id, mode: 'dropoff' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body;
  };

  test('recycling an item needs a weight inside the category’s plausible range', async () => {
    const r = await itemReq('Dead laptop', 'electronics', 'recycle', 'Athens Central Recycling Centre');
    await call('centre', 'POST', `/partner/requests/${r.id}/status`, { status: 'accepted' });
    const done = (body) => call('centre', 'POST', `/partner/requests/${r.id}/status`, { status: 'completed', code: r.handover_code, ...body });
    assert.equal((await done({})).status, 422, 'weight required for recycling');
    assert.equal((await done({ weight_kg: 400 })).status, 422, '400 kg laptop is implausible');
    const ok = await done({ weight_kg: 2.1 });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.verified_kg, 2.1);
  });

  test('an expired drop-off pass cannot be redeemed', async () => {
    const r = await itemReq('Broken radio', 'electronics', 'repair', 'ReFix Repair Café');
    db.prepare("UPDATE requests SET expires_at = datetime('now','-1 day') WHERE id = ?").run(r.id);
    await call('repair', 'POST', `/partner/requests/${r.id}/status`, { status: 'accepted' });
    assert.equal((await call('repair', 'POST', `/partner/requests/${r.id}/status`, { status: 'completed', code: r.handover_code })).status, 410);
    assert.equal((await call('repair', 'GET', `/partner/passes/${r.handover_code}`)).body.expired, true);
  });

  test('the partner REST API needs the code too', async () => {
    const r = await itemReq('Broken hair dryer', 'appliances', 'repair', 'ReFix Repair Café');
    const key = (await call('repair', 'POST', '/partner/api-key')).body.api_key;
    const patch = (body) => call(null, 'PATCH', `/v1/partner/requests/${r.id}`, body, { 'X-API-Key': key });
    assert.equal((await patch({ status: 'accepted' })).status, 200);
    assert.equal((await patch({ status: 'completed' })).status, 422);
    assert.equal((await patch({ status: 'completed', code: r.handover_code })).status, 200);
  });

  test(`no more than ${RULES.dailyPointsCap} points a day, but impact still counts`, async () => {
    const zoe = db.prepare("SELECT id FROM users WHERE name = 'Zoe Tester'").get().id;
    const today = Number(db.prepare("SELECT COALESCE(SUM(delta),0) p FROM points_ledger WHERE user_id = ? AND delta > 0 AND action IS NOT NULL AND date(at) = date('now')").get(zoe).p);
    db.prepare("INSERT INTO points_ledger (user_id, delta, reason, action) VALUES (?,?,?,?)").run(zoe, RULES.dailyPointsCap - today - 5, 'test top-up', 'donate');
    const r = await itemReq('Broken toaster', 'appliances', 'repair', 'ReFix Repair Café');
    await call('repair', 'POST', `/partner/requests/${r.id}/status`, { status: 'accepted' });
    const before = await call('zoe', 'GET', '/me/impact');
    const ok = await call('repair', 'POST', `/partner/requests/${r.id}/status`, { status: 'completed', code: r.handover_code });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.points_awarded, 5, 'capped');
    const after = (await call('zoe', 'GET', '/me/impact')).body;
    assert.equal(after.points - before.body.points, 5);
    assert.ok(after.co2_kg > before.body.co2_kg, 'CO2e still recorded');
    assert.match((await call('zoe', 'GET', '/me/ledger')).body[0].reason, /daily points cap/);
  });
});

describe('operator alerts for gaming patterns', () => {
  test('repeated verifications for one citizen raise a collusion alert', () => {
    const zoe = db.prepare("SELECT id FROM users WHERE name = 'Zoe Tester'").get().id;
    const refix = allPartners(db).find((p) => p.name === 'ReFix Repair Café').id;
    db.prepare("UPDATE requests SET partner_id = ? WHERE user_id = ? AND status = 'completed'").run(refix, zoe);
    const list = alerts(db, allPartners(db));
    assert.ok(list.some((a) => a.id.startsWith('pair-') && a.body.includes('Zoe')), JSON.stringify(list.map((a) => a.id)));
  });
});
