import path from 'node:path';
import fs from 'node:fs';
import { openDb } from './db.js';
import { applyDemoPassword, seedIfEmpty } from './seed.js';
import { createApp } from './app.js';
import { recyclingPoints } from './lib/osm.js';

// Minimal .env loader for local development (Railway injects variables directly).
const envFile = path.resolve('.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const dataDir = path.resolve(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || './data');
const db = openDb(path.join(dataDir, 'recyclinghub.db'));
if (seedIfEmpty(db)) console.log('[seed] demo ecosystem created');
const demoPw = applyDemoPassword(db);
if (demoPw) console.log(`[demo] DEMO_PASSWORD applied to ${demoPw} demo accounts`);

const app = createApp(db);
const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`RecyclingHub running on http://localhost:${port}`);
  // Warm the OpenStreetMap open-data cache in the background so the map layer opens instantly.
  if (process.env.NODE_ENV !== 'test') recyclingPoints().then((p) => console.log(`[osm] cached ${p.length} recycling points`)).catch((e) => console.warn('[osm] prefetch failed:', e.message));
});

const shutdown = () => { server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
