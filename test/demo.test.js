import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { seedIfEmpty, applyDemoPassword, DEMO_ACCOUNTS } from '../server/seed.js';
import { createApp } from '../server/app.js';

describe('DEMO_PASSWORD: typed sign-in for demo accounts', () => {
  let server, base, db;
  const login = async (email, password) => {
    const res = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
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

  test('unset: demo accounts stay one-click only', async () => {
    assert.equal(applyDemoPassword(db, ''), 0);
    assert.equal((await login('demo@recyclinghub.app', 'presentation-2026')).status, 401);
  });

  test('too short a password is ignored', () => {
    assert.equal(applyDemoPassword(db, 'short'), 0);
  });

  test('set: every demo role signs in with its email and lands in the right role', async () => {
    assert.equal(applyDemoPassword(db, 'presentation-2026'), DEMO_ACCOUNTS.length);
    const expected = { citizen: 'citizen', partner: 'partner', repair: 'partner', courier: 'partner', admin: 'admin' };
    for (const a of DEMO_ACCOUNTS) {
      const r = await login(a.email, 'presentation-2026');
      assert.equal(r.status, 200, a.email);
      assert.equal(r.body.user.role, expected[a.role], a.email);
    }
    assert.equal((await login('demo@recyclinghub.app', 'wrong-password')).status, 401);
  });
});
