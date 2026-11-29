import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { seedIfEmpty } from '../server/seed.js';
import { createApp } from '../server/app.js';
import { base32Encode, base32Decode, hotp, totp, verifyTotp, encrypt, decrypt, stepAt } from '../server/lib/totp.js';

describe('TOTP (RFC 6238 Appendix B, SHA-1, 8 digits)', () => {
  const key = Buffer.from('12345678901234567890');
  const vectors = [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130']];
  for (const [t, expected] of vectors) {
    test(`T=${t} → ${expected}`, () => assert.equal(hotp(key, Math.floor(t / 30), 8), expected));
  }
  test('base32 round-trips', () => assert.deepEqual(base32Decode(base32Encode(key)), key));
  test('verify accepts ±1 step and rejects replay', () => {
    const secret = base32Encode(key);
    const now = 1_700_000_000_000;
    const code = totp(secret, now - 30_000);
    const step = verifyTotp(secret, code, { ms: now });
    assert.equal(step, stepAt(now) - 1);
    assert.equal(verifyTotp(secret, code, { ms: now, lastStep: step }), null);
    assert.equal(verifyTotp(secret, '000000', { ms: now }), null);
  });
  test('secrets are encrypted at rest (AES-256-GCM)', () => {
    const blob = encrypt('JBSWY3DPEHPK3PXP');
    assert.ok(!blob.includes('JBSWY3DP'));
    assert.equal(decrypt(blob), 'JBSWY3DPEHPK3PXP');
  });
});

describe('2FA sign-in flow', () => {
  let server, base, db, cookie = '';
  const call = async (method, url, body, useCookie = true) => {
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: useCookie ? cookie : '' }, body: body ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return { status: res.status, body: await res.json() };
  };
  before(async () => {
    db = openDb(':memory:');
    seedIfEmpty(db);
    server = createApp(db, { serveClient: false }).listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}/api`;
  });
  after(() => { server.close(); db.close(); });

  test('enrol, challenge, verify, replay, recovery', async () => {
    const email = `mfa${Date.now()}@example.test`;
    assert.equal((await call('POST', '/auth/register', { name: 'Mfa Tester', email, password: 'longpassword', place: 'Thessaloniki', consents: { terms: true } })).status, 201);
    const setup = await call('POST', '/auth/mfa/setup');
    assert.match(setup.body.otpauth, /^otpauth:\/\/totp\/RecyclingHub/);
    assert.match(setup.body.qr, /^data:image\/png;base64,/);
    const secret = setup.body.secret.replace(/ /g, '');
    assert.equal((await call('POST', '/auth/mfa/enable', { code: '123456' })).status, 401);
    const c0 = totp(secret);
    const en = await call('POST', '/auth/mfa/enable', { code: c0 });
    assert.equal(en.status, 200);
    assert.equal(en.body.recovery_codes.length, 8);

    await call('POST', '/auth/logout');
    cookie = '';
    const login = await call('POST', '/auth/login', { email, password: 'longpassword' });
    assert.equal(login.body.mfa_required, true);
    assert.ok(!cookie, 'no session before second factor');
    // same code as enrolment step is a replay → rejected; next step's code works
    const replay = await call('POST', '/auth/mfa/verify', { mfa_token: login.body.mfa_token, code: c0 });
    assert.equal(replay.status, 401);
    const ok = await call('POST', '/auth/mfa/verify', { mfa_token: login.body.mfa_token, code: totp(secret, Date.now() + 30_000) });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.user.mfa_enabled, true);

    cookie = '';
    const login2 = await call('POST', '/auth/login', { email, password: 'longpassword' });
    const rc = en.body.recovery_codes[0];
    assert.equal((await call('POST', '/auth/mfa/verify', { mfa_token: login2.body.mfa_token, code: rc })).body.recovery_left, 7);
    cookie = '';
    const login3 = await call('POST', '/auth/login', { email, password: 'longpassword' });
    assert.equal((await call('POST', '/auth/mfa/verify', { mfa_token: login3.body.mfa_token, code: rc })).status, 401, 'recovery code is single-use');
  });

  test('partners exist across Greece and matching stays local', async () => {
    const partners = (await call('GET', '/map/partners', null, false)).body;
    const cities = new Set(partners.map((p) => p.city));
    assert.ok(partners.length > 100, `only ${partners.length} partners`);
    assert.ok(cities.has('Thessaloniki') && cities.has('Heraklion') && cities.has('Patras'));
    assert.ok(partners.every((p) => p.photo));
    cookie = '';
    const reg = await call('POST', '/auth/register', { name: 'Thess User', email: `th${Date.now()}@example.test`, password: 'longpassword', place: 'Thessaloniki', lat: null, lng: null, consents: { terms: true, location: true } });
    assert.equal(reg.body.user.city, 'Thessaloniki', 'null coordinates must not be treated as 0,0');
    const item = await call('POST', '/items', { title: 'Broken toaster', category: 'appliances', condition: 'broken', ai_source: 'manual' });
    assert.ok(item.body.photo, 'item gets a real photo');
    const repair = item.body.recommendation.options.find((o) => o.action === 'repair');
    assert.ok(repair.partners.length > 0);
    assert.ok(repair.partners.every((p) => p.city === 'Thessaloniki'), JSON.stringify(repair.partners.map((p) => p.city)));
  });
});
