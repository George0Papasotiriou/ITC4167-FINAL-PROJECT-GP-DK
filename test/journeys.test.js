/**
 * Role × journey matrix. Every cell is an executable journey against a fresh
 * in-memory ecosystem: anonymous visitor, citizen (seller/buyer), receiving
 * partner, courier, and operator. Includes negative RBAC tests, every
 * important state-machine edge, a reservation race and data invariants.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { seedIfEmpty } from '../server/seed.js';
import { createApp } from '../server/app.js';

let server, base, db;
const sessions = {};

async function call(who, method, url, body, headers = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who && sessions[who] ? { Cookie: sessions[who] } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const set = res.headers.get('set-cookie');
  if (set && who) sessions[who] = set.split(';')[0];
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, body: json };
}
const demo = (who, role) => call(who, 'POST', '/auth/demo', { role });
const register = (who, place) => call(who, 'POST', '/auth/register', { name: `${who} Tester`, email: `${who}-${Date.now()}@example.test`, password: 'longpassword1', place, consents: { terms: true, location: true } });
const points = async (who) => (await call(who, 'GET', '/me/impact')).body.points;
const newItem = (who, body) => call(who, 'POST', '/items', { ai_source: 'manual', ...body });
const optionFor = (item, action) => item.recommendation.options.find((o) => o.action === action);

before(async () => {
  process.env.DEMO_MODE = 'true';
  db = openDb(':memory:');
  seedIfEmpty(db);
  server = createApp(db, { serveClient: false }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
  await demo('repair', 'repair');
  await demo('recycler', 'partner');
  await demo('courier', 'courier');
  await demo('admin', 'admin');
  await register('alice', 'Pangrati'); // seller
  await register('bob', 'Koukaki'); // buyer
  await register('carol', 'Kypseli'); // second buyer, other neighbourhood
});
after(() => { server.close(); db.close(); });

describe('anonymous visitor', () => {
  test('public surface is open, private surface is closed', async () => {
    for (const u of ['/health', '/meta', '/map/partners', '/v1/open/stats', '/v1/open/partners', '/openapi.json']) assert.equal((await call(null, 'GET', u)).status, 200, u);
    for (const u of ['/me/home', '/items', '/requests', '/listings', '/rewards', '/notifications', '/partner/overview', '/admin/overview', '/admin/audit']) assert.equal((await call(null, 'GET', u)).status, 401, u);
    assert.equal((await call(null, 'POST', '/requests', {})).status, 401);
  });
});

describe('RBAC: every role is refused what it must not do', () => {
  test('partners and operators cannot act as citizens', async () => {
    for (const who of ['repair', 'admin', 'courier']) {
      assert.equal((await newItem(who, { title: 'x item', category: 'toys', condition: 'good' })).status, 403, `${who} items`);
      assert.equal((await call(who, 'POST', '/requests', { item_id: 1, action: 'repair', partner_id: 1 })).status, 403, `${who} requests`);
      assert.equal((await call(who, 'POST', '/listings', { item_id: 1 })).status, 403, `${who} listings`);
      assert.equal((await call(who, 'POST', '/listings/1/reserve')).status, 403, `${who} reserve`);
      assert.equal((await call(who, 'POST', '/rewards/1/redeem')).status, 403, `${who} redeem`);
    }
  });
  test('citizens cannot reach partner or operator tools', async () => {
    for (const u of ['/partner/overview', '/admin/overview', '/admin/audit', '/admin/users']) assert.equal((await call('alice', 'GET', u)).status, 403, u);
    assert.equal((await call('alice', 'POST', '/partner/api-key')).status, 403);
    assert.equal((await call('alice', 'PATCH', '/partner/settings', { capacity: 999 })).status, 403);
  });
  test('partners cannot reach the operator console', async () => {
    assert.equal((await call('repair', 'GET', '/admin/overview')).status, 403);
  });
});

describe('citizen ↔ partner ↔ courier: request lifecycle', () => {
  let item, req, refix;

  test('scan → recommendation → pickup request reaches partner and courier', async () => {
    item = (await newItem('alice', { title: 'Broken kettle', category: 'appliances', condition: 'broken', est_weight_kg: 1.5 })).body;
    assert.equal(item.status, 'draft');
    assert.ok(item.photo, 'real photo assigned');
    const repair = optionFor(item, 'repair');
    assert.ok(repair && repair.partners.length);
    refix = repair.partners.find((p) => p.name.includes('ReFix')) || repair.partners[0];
    const r = await call('alice', 'POST', '/requests', { item_id: item.id, action: 'repair', partner_id: refix.id, mode: 'pickup', slot: 'Tomorrow 09:00' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    req = r.body;
    assert.ok(req.courier_name, 'a courier is assigned to pickups');
    // receiving partner and courier both see it
    const inbox = (await call('repair', 'GET', '/partner/overview')).body.requests;
    assert.ok(inbox.some((x) => x.id === req.id && !x.as_courier));
    // sign the courier demo account in as whichever courier the engine assigned
    const { courier_id } = db.prepare('SELECT courier_id FROM requests WHERE id = ?').get(req.id);
    assert.ok(courier_id);
    const cu = db.prepare("SELECT u.id FROM users u JOIN partners p ON p.id = u.partner_id WHERE p.name = 'GreenWheels Collections'").get();
    db.prepare('UPDATE users SET partner_id = ? WHERE id = ?').run(courier_id, cu.id);
    const courierInbox = (await call('courier', 'GET', '/partner/overview')).body.requests;
    const job = courierInbox.find((x) => x.id === req.id);
    assert.ok(job && job.as_courier, 'courier sees the pickup job');
    const notified = db.prepare("SELECT COUNT(*) c FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.partner_id = ? AND n.title = 'New pickup assigned'").get(courier_id).c;
    assert.ok(Number(notified) > 0, 'the assigned courier team was notified');
  });

  test('item locks while a plan is active', async () => {
    assert.equal((await call('alice', 'PATCH', `/items/${item.id}`, { condition: 'good' })).status, 409);
    assert.equal((await call('alice', 'POST', '/requests', { item_id: item.id, action: 'recycle', partner_id: refix.id })).status, 409);
    assert.equal((await call('alice', 'POST', '/listings', { item_id: item.id, kind: 'free' })).status, 409);
  });

  test('other people cannot touch the request', async () => {
    assert.equal((await call('recycler', 'POST', `/partner/requests/${req.id}/status`, { status: 'accepted' })).status, 403, 'other partner');
    assert.equal((await call('bob', 'GET', `/requests/${req.id}`)).status, 404, 'other citizen cannot read it');
    assert.equal((await call('bob', 'POST', `/requests/${req.id}/cancel`)).status, 403, 'other citizen cannot cancel it');
  });

  test('state machine: illegal edges refused, legal path works, points once', async () => {
    const step = (who, status, extra = {}) => call(who, 'POST', `/partner/requests/${req.id}/status`, { status, ...extra });
    assert.match(req.handover_code, /^[A-HJ-NP-Z2-9]{6}$/, 'the citizen gets a 6-character pass code');
    assert.equal((await step('repair', 'completed')).status, 409, 'requested → completed');
    assert.equal((await step('repair', 'in_transit')).status, 409, 'requested → in_transit');
    assert.equal((await step('repair', 'accepted')).status, 200);
    assert.equal((await step('repair', 'accepted')).status, 409, 'accepted → accepted');
    assert.equal((await step('repair', 'scheduled')).status, 200);
    assert.equal((await step('courier', 'accepted')).status, 403, 'courier may not accept');
    assert.equal((await step('courier', 'completed')).status, 403, 'courier may not complete');
    assert.equal((await step('courier', 'in_transit')).status, 422, 'no collection without the QR pass');
    assert.equal((await step('courier', 'in_transit', { code: 'AAAAAA' })).status, 422, 'wrong code refused');
    assert.equal((await step('courier', 'in_transit', { code: req.handover_code.toLowerCase() })).status, 200, 'courier scans the pass at the door');
    assert.ok((await call('repair', 'GET', '/notifications')).body.some((n) => n.title.includes('collected by courier')), 'partner told the courier has it');
    assert.equal((await call('alice', 'POST', `/requests/${req.id}/cancel`)).status, 409, 'cannot cancel once collected');
    const before = await points('alice');
    assert.equal((await step('repair', 'completed')).status, 200);
    assert.equal((await step('repair', 'completed')).status, 409, 'no double completion');
    const credited = db.prepare('SELECT points_awarded, verify_method, verified_by FROM requests WHERE id = ?').get(req.id);
    assert.equal((await points('alice')) - before, credited.points_awarded, 'credited exactly once');
    assert.equal(credited.verify_method, 'qr_pickup');
    assert.ok(credited.verified_by, 'verifier recorded');
    const detail = (await call('alice', 'GET', `/requests/${req.id}`)).body;
    assert.deepEqual(detail.events.map((e) => e.status), ['requested', 'accepted', 'scheduled', 'in_transit', 'completed']);
  });

  test('rejection returns the item to the citizen, who can re-route it', async () => {
    const it = (await newItem('alice', { title: 'Old laptop', category: 'electronics', condition: 'broken' })).body;
    const opt = optionFor(it, 'repair');
    const first = (await call('alice', 'POST', '/requests', { item_id: it.id, action: 'repair', partner_id: opt.partners[0].id, mode: 'dropoff' })).body;
    // the right partner account declines it
    const owner = db.prepare('SELECT u.email FROM users u WHERE u.partner_id = ? LIMIT 1').get(first.partner_id);
    sessions.owner = null;
    const login = db.prepare('SELECT id FROM users WHERE email = ?').get(owner.email);
    assert.ok(login);
    const ownerIsRepair = first.partner_name.includes('ReFix');
    const actor = ownerIsRepair ? 'repair' : null;
    if (actor) {
      assert.equal((await call(actor, 'POST', `/partner/requests/${first.id}/status`, { status: 'rejected' })).status, 200);
    } else {
      // use the partner REST API with a freshly issued key for whichever partner it is
      db.prepare('UPDATE users SET partner_id = ? WHERE email = ?').run(first.partner_id, 'partner@recyclinghub.app');
      await demo('owner', 'partner');
      const key = (await call('owner', 'POST', '/partner/api-key')).body.api_key;
      assert.equal((await call(null, 'PATCH', `/v1/partner/requests/${first.id}`, { status: 'rejected' }, { 'X-API-Key': key })).status, 200);
    }
    const back = (await call('alice', 'GET', `/items/${it.id}`)).body;
    assert.equal(back.status, 'draft', 'item back in the citizen’s hands');
    assert.equal((await call('alice', 'GET', `/requests/${first.id}`)).body.item_status, 'draft');
    const second = await call('alice', 'POST', '/requests', { item_id: it.id, action: 'recycle', partner_id: optionFor(back, 'recycle').partners[0].id, mode: 'dropoff' });
    assert.equal(second.status, 201, 're-routed to another next life');
    assert.equal((await call('alice', 'POST', `/requests/${second.body.id}/cancel`)).status, 200, 'citizen can cancel before collection');
    assert.equal((await call('alice', 'GET', `/items/${it.id}`)).body.status, 'draft');
  });

  test('drop-offs have no courier step', async () => {
    const it = (await newItem('alice', { title: 'Toy car', category: 'toys', condition: 'broken' })).body;
    const p = optionFor(it, 'repair').partners.find((x) => x.name.includes('ReFix'));
    assert.ok(p, 'ReFix is matched for a Pangrati citizen');
    const r = (await call('alice', 'POST', '/requests', { item_id: it.id, action: 'repair', partner_id: p.id, mode: 'dropoff' })).body;
    await call('repair', 'POST', `/partner/requests/${r.id}/status`, { status: 'accepted' });
    assert.equal((await call('repair', 'POST', `/partner/requests/${r.id}/status`, { status: 'in_transit' })).status, 409);
    assert.equal((await call('repair', 'POST', `/partner/requests/${r.id}/status`, { status: 'completed' })).status, 422, 'no points without the pass');
    assert.equal((await call('repair', 'POST', `/partner/requests/${r.id}/status`, { status: 'completed', code: r.handover_code })).status, 200);
  });

  test('a partner at full capacity is protected', async () => {
    const ov = (await call('repair', 'GET', '/partner/overview')).body;
    await call('repair', 'PATCH', '/partner/settings', { capacity: Math.max(1, ov.partner.load) });
    const it = (await newItem('bob', { title: 'Blender', category: 'appliances', condition: 'broken' })).body;
    const r = await call('bob', 'POST', '/requests', { item_id: it.id, action: 'repair', partner_id: ov.partner.id, mode: 'dropoff' });
    assert.equal(r.status, 409);
    assert.ok(!optionFor((await call('bob', 'GET', `/items/${it.id}`)).body, 'repair').partners.some((p) => p.id === ov.partner.id), 'full partner no longer matched');
    await call('repair', 'PATCH', '/partner/settings', { capacity: 25 });
  });

  test('everyday recyclables skip the photo flow and get a drop-off pass instead', async () => {
    const r = await newItem('alice', { title: 'AA batteries', category: 'batteries', condition: 'scrap', hazardous: true });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /drop-off pass/);
  });

  test('the condition comes from the citizen’s check, not the AI', async () => {
    const it = (await newItem('alice', { title: 'Desk lamp', category: 'appliances', ai_source: 'mobilenet', condition_check: { usable: 'partly', wear: 'light', complete: 'yes' } })).body;
    assert.equal(it.condition, 'broken');
    assert.deepEqual(it.condition_check, { usable: 'partly', wear: 'light', complete: 'yes' });
    assert.equal((await newItem('alice', { title: 'Desk lamp', category: 'appliances', condition_check: { usable: 'maybe' } })).status, 400);
  });

  test('pilot: sign-up outside the Municipality of Athens joins the waitlist', async () => {
    const r = await register('dora', 'Kos');
    assert.equal(r.status, 403);
    assert.equal(r.body.waitlisted, true);
    assert.ok(db.prepare("SELECT 1 FROM waitlist WHERE city = 'Kos'").get());
    assert.equal((await register('erin', 'Kallithea')).status, 403, 'a neighbouring municipality is not in the pilot');
    const meta = (await call(null, 'GET', '/meta')).body;
    assert.ok(meta.places.every((p) => p.city === 'Athens'));
    assert.ok(meta.pilot.expansion.includes('Thessaloniki'));
    assert.equal((await call('alice', 'PATCH', '/me', { place: 'Patras' })).status, 400);
  });

  test('matching stays inside the pilot', async () => {
    const it = (await newItem('carol', { title: 'Old bike', category: 'bikes_sports', condition: 'broken' })).body;
    assert.equal(it.recommendation.pickup_available, true);
    for (const o of it.recommendation.options) for (const p of o.partners) assert.equal(p.city, 'Athens', p.name);
  });
});

describe('marketplace: seller ↔ buyers', () => {
  let listing;
  test('list → reserve (race) → cancel → reserve → withdraw → relist → hand-over', async () => {
    const it = (await newItem('alice', { title: 'Wooden chair', category: 'furniture', condition: 'good', est_value_eur: 30 })).body;
    listing = (await call('alice', 'POST', '/listings', { item_id: it.id, kind: 'sale', price_eur: 20 })).body;
    assert.equal(listing.status, 'active');
    assert.equal((await call('alice', 'POST', `/listings/${listing.id}/reserve`)).status, 400, 'cannot buy own listing');
    // race: two buyers at once, exactly one wins
    const [b, c] = await Promise.all([call('bob', 'POST', `/listings/${listing.id}/reserve`), call('carol', 'POST', `/listings/${listing.id}/reserve`)]);
    assert.deepEqual([b.status, c.status].sort(), [200, 409]);
    const winner = b.status === 200 ? 'bob' : 'carol';
    const loser = winner === 'bob' ? 'carol' : 'bob';
    assert.ok((await call(winner, 'GET', '/listings?bought=1')).body.some((l) => l.id === listing.id && l.bought), 'buyer can see the reservation');
    assert.ok(!(await call('alice', 'GET', '/listings')).body.some((l) => l.id === listing.id), 'reserved listing leaves Browse');
    assert.equal((await call(winner, 'POST', `/listings/${listing.id}/complete`)).status, 404, 'buyer cannot complete');
    assert.equal((await call(loser, 'POST', `/listings/${listing.id}/cancel`)).status, 404, 'only the buyer can cancel');
    assert.equal((await call(winner, 'POST', `/listings/${listing.id}/cancel`)).status, 200);
    assert.equal((await call('alice', 'GET', `/listings/${listing.id}`)).body.status, 'active');
    assert.equal((await call('bob', 'POST', `/listings/${listing.id}/reserve`)).status, 200);
    assert.equal((await call('alice', 'POST', `/listings/${listing.id}/withdraw`)).status, 200);
    assert.equal((await call('alice', 'GET', `/items/${it.id}`)).body.status, 'draft');
    const notes = (await call('bob', 'GET', '/notifications')).body;
    assert.ok(notes.some((n) => n.title.includes('Reservation cancelled')), 'buyer told about withdrawal');
    listing = (await call('alice', 'POST', '/listings', { item_id: it.id, kind: 'sale', price_eur: 18 })).body;
    const reserved = await call('bob', 'POST', `/listings/${listing.id}/reserve`);
    assert.equal(reserved.status, 200);
    assert.match(reserved.body.handover_code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal((await call('bob', 'GET', `/listings/${listing.id}`)).body.handover_code, reserved.body.handover_code, 'the buyer sees their code');
    assert.equal((await call('alice', 'GET', `/listings/${listing.id}`)).body.handover_code, undefined, 'the seller does not');
    const [sa, sb] = [await points('alice'), await points('bob')];
    assert.equal((await call('alice', 'POST', `/listings/${listing.id}/complete`)).status, 422, 'no sale without the buyer’s code');
    const done = await call('alice', 'POST', `/listings/${listing.id}/complete`, { code: reserved.body.handover_code });
    assert.equal(done.status, 200);
    assert.equal((await points('alice')) - sa, done.body.points);
    assert.equal((await points('bob')) - sb, 15);
    assert.equal((await call('alice', 'POST', `/listings/${listing.id}/complete`)).status, 409);
  });
  test('anti-gaming: the same pair trading again within 30 days earns nothing', async () => {
    const it = (await newItem('alice', { title: 'Picture frame', category: 'furniture', condition: 'good' })).body;
    const l = (await call('alice', 'POST', '/listings', { item_id: it.id, kind: 'sale', price_eur: 5 })).body;
    const code = (await call('bob', 'POST', `/listings/${l.id}/reserve`)).body.handover_code;
    const [sa, sb] = [await points('alice'), await points('bob')];
    const done = await call('alice', 'POST', `/listings/${l.id}/complete`, { code });
    assert.equal(done.status, 200);
    assert.equal(done.body.repeat_pair, true);
    assert.equal((await points('alice')) - sa, 0);
    assert.equal((await points('bob')) - sb, 0);
  });
  test('free and swap listings carry no price', async () => {
    const it = (await newItem('alice', { title: 'Board game', category: 'toys', condition: 'good' })).body;
    const l = (await call('alice', 'POST', '/listings', { item_id: it.id, kind: 'swap', price_eur: 99 })).body;
    assert.equal(l.price_eur, 0);
    const r = await call('bob', 'POST', `/listings/${l.id}/reserve`);
    assert.equal(r.body.payment_ref, null, 'no payment for swaps');
  });
  test('nearest sort orders by real distance', async () => {
    const rows = (await call('carol', 'GET', '/listings?sort=near')).body;
    const d = rows.map((r) => r.distance_km).filter((x) => x != null);
    assert.ok(d.length > 3);
    assert.deepEqual(d, [...d].sort((a, b) => a - b));
    const picks = (await call('carol', 'GET', '/me/home')).body.picks.map((p) => p.distance_km);
    assert.deepEqual(picks, [...picks].sort((a, b) => a - b), 'home picks are nearest first');
  });
});

describe('rewards, notifications, operator', () => {
  test('rewards: cannot overspend; redeem debits ledger and stock', async () => {
    const { rewards, balance } = (await call('carol', 'GET', '/rewards')).body;
    const pricey = rewards.find((r) => r.cost > balance);
    assert.equal((await call('carol', 'POST', `/rewards/${pricey.id}/redeem`)).status, 409);
    const cheap = [...rewards].sort((a, b) => a.cost - b.cost)[0];
    const bal = await points('alice');
    if (bal >= cheap.cost) {
      const r = await call('alice', 'POST', `/rewards/${cheap.id}/redeem`);
      assert.equal(r.status, 200);
      assert.equal(r.body.balance, bal - cheap.cost);
      assert.equal((await call('alice', 'GET', '/rewards')).body.rewards.find((x) => x.id === cheap.id).stock, cheap.stock - 1);
    }
  });
  test('notifications: unread then read', async () => {
    const n = (await call('alice', 'GET', '/notifications')).body;
    assert.ok(n.some((x) => !x.read));
    await call('alice', 'POST', '/notifications/read');
    assert.ok((await call('alice', 'GET', '/notifications')).body.every((x) => x.read));
  });
  test('operator sees the story in KPIs and the audit trail', async () => {
    const ov = (await call('admin', 'GET', '/admin/overview')).body;
    assert.ok(ov.stats.partners >= 10 && ov.alerts.length > 0 && ov.health.length >= 6);
    const audit = (await call('admin', 'GET', '/admin/audit?limit=200')).body.map((a) => a.action);
    for (const a of ['reward.verified', 'pass.bad_code', 'auth.waitlist', 'request.create', 'request.accepted', 'request.completed', 'request.rejected', 'listing.reserve', 'listing.cancel_reservation', 'listing.withdraw', 'listing.complete']) assert.ok(audit.includes(a), a);
    const users = (await call('admin', 'GET', '/admin/users')).body;
    assert.ok(users.every((u) => !('email' in u)), 'operators never see contact details');
  });
});

describe('data invariants hold after every journey', () => {
  test('database is internally consistent', () => {
    const one = (sql) => db.prepare(sql).all();
    assert.deepEqual(one(`SELECT r.code FROM requests r WHERE r.status = 'completed' AND (SELECT COUNT(*) FROM points_ledger l WHERE l.ref = r.code) != 1`), [], 'each completed request credited exactly once');
    assert.deepEqual(one(`SELECT r.code FROM requests r WHERE r.status != 'completed' AND EXISTS (SELECT 1 FROM points_ledger l WHERE l.ref = r.code)`), [], 'no points for unfinished requests');
    assert.deepEqual(one(`SELECT i.id FROM items i WHERE i.status = 'in_progress' AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.item_id = i.id AND r.status IN ('requested','accepted','scheduled','in_transit'))`), [], 'in-progress items have an open request');
    assert.deepEqual(one(`SELECT i.id FROM items i WHERE i.status = 'listed' AND NOT EXISTS (SELECT 1 FROM listings l WHERE l.item_id = i.id AND l.status IN ('active','reserved'))`), [], 'listed items have a live listing');
    assert.deepEqual(one(`SELECT id FROM listings WHERE status = 'reserved' AND buyer_id IS NULL`), [], 'reservations have a buyer');
    assert.deepEqual(one(`SELECT id FROM rewards WHERE stock < 0`), [], 'stock never negative');
    assert.deepEqual(one(`SELECT item_id FROM requests WHERE status IN ('requested','accepted','scheduled','in_transit') GROUP BY item_id HAVING COUNT(*) > 1`), [], 'one open request per item');
    assert.deepEqual(one(`SELECT user_id FROM points_ledger GROUP BY user_id HAVING SUM(delta) < 0`), [], 'no negative balances');
    assert.deepEqual(one(`SELECT code FROM requests WHERE mode = 'dropoff' AND (status = 'in_transit' OR courier_id IS NOT NULL)`), [], 'drop-offs never involve a courier');
    const far = one(`SELECT r.code, u.lat ul, u.lng ug, c.lat cl, c.lng cg FROM requests r JOIN users u ON u.id = r.user_id JOIN partners c ON c.id = r.courier_id WHERE u.lat IS NOT NULL`)
      .filter((x) => Math.hypot(x.ul - x.cl, (x.ug - x.cg) * Math.cos((x.ul * Math.PI) / 180)) * 111 > 40);
    assert.deepEqual(far.map((x) => x.code), [], 'every courier is within 40 km of its pickup');
  });
});
