import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS partners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,              -- recycling_center | repair_shop | charity | second_hand | courier
  description TEXT,
  district TEXT,
  address TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  accepts TEXT NOT NULL DEFAULT '[]', -- JSON array of category keys
  hours TEXT,
  phone TEXT,
  rating REAL DEFAULT 4.5,
  capacity INTEGER NOT NULL DEFAULT 40,  -- open requests it can handle per week
  api_key_hash TEXT,
  api_key_hint TEXT,
  is_demo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'citizen', -- citizen | partner | admin
  partner_id INTEGER REFERENCES partners(id),
  district TEXT,
  lat REAL, lng REAL,
  avatar_hue INTEGER DEFAULT 150,
  consent_analytics INTEGER NOT NULL DEFAULT 0,
  consent_location INTEGER NOT NULL DEFAULT 0,
  consent_marketing INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_active TEXT
);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  material TEXT,
  condition TEXT NOT NULL,
  notes TEXT,
  est_weight_kg REAL NOT NULL DEFAULT 1,
  est_value_eur REAL NOT NULL DEFAULT 0,
  repairable INTEGER NOT NULL DEFAULT 0,
  hazardous INTEGER NOT NULL DEFAULT 0,
  ai_source TEXT,                  -- gemini | claude | mobilenet | manual
  ai_confidence REAL,
  ai_labels TEXT,
  image TEXT,                      -- downscaled data URL (EXIF stripped client-side)
  recommendation TEXT,             -- JSON snapshot of the engine output
  chosen_action TEXT,
  status TEXT NOT NULL DEFAULT 'draft', -- draft | in_progress | listed | completed | cancelled
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  item_id INTEGER NOT NULL REFERENCES items(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  partner_id INTEGER NOT NULL REFERENCES partners(id),
  courier_id INTEGER REFERENCES partners(id),
  action TEXT NOT NULL,            -- donate | repair | recycle | sell
  mode TEXT NOT NULL DEFAULT 'dropoff', -- dropoff | pickup
  slot TEXT,
  quote_eur REAL,
  status TEXT NOT NULL DEFAULT 'requested', -- requested | accepted | scheduled | in_transit | completed | rejected | cancelled
  points_awarded INTEGER DEFAULT 0,
  co2_kg REAL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS request_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES requests(id),
  status TEXT NOT NULL,
  note TEXT,
  actor TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL REFERENCES items(id),
  seller_id INTEGER NOT NULL REFERENCES users(id),
  buyer_id INTEGER REFERENCES users(id),
  kind TEXT NOT NULL,              -- sale | free | swap
  price_eur REAL NOT NULL DEFAULT 0,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active', -- active | reserved | completed | withdrawn
  payment_ref TEXT,
  views INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS points_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  ref TEXT,
  co2_kg REAL NOT NULL DEFAULT 0,
  kg_diverted REAL NOT NULL DEFAULT 0,
  action TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rewards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partner_id INTEGER REFERENCES partners(id),
  title TEXT NOT NULL,
  description TEXT,
  cost INTEGER NOT NULL,
  icon TEXT,
  stock INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS redemptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  reward_id INTEGER NOT NULL REFERENCES rewards(id),
  code TEXT NOT NULL,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  read INTEGER NOT NULL DEFAULT 0,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  actor_label TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  ip TEXT,
  meta TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_items_user ON items(user_id);
CREATE INDEX IF NOT EXISTS idx_requests_user ON requests(user_id);
CREATE INDEX IF NOT EXISTS idx_requests_partner ON requests(partner_id, status);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON points_ledger(user_id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read);
CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status);

CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS waitlist (email TEXT PRIMARY KEY, place TEXT, city TEXT, at TEXT DEFAULT (datetime('now')));
`;

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

/** Additive, idempotent migrations so an existing volume-backed DB upgrades in place. */
const COLUMNS = {
  users: ['mfa_enabled INTEGER NOT NULL DEFAULT 0', 'mfa_secret TEXT', 'mfa_pending TEXT', 'mfa_last_step INTEGER NOT NULL DEFAULT -1', 'mfa_recovery TEXT', 'city TEXT'],
  items: ['photo TEXT', 'condition_check TEXT'],
  // verified rewards: single-use hand-over code (shown as a QR), what the partner confirmed and how
  requests: ['handover_code TEXT', 'verified_at TEXT', 'verified_by TEXT', 'verified_kg REAL', 'verify_method TEXT', 'materials TEXT', 'expires_at TEXT'],
  listings: ['handover_code TEXT'],
  partners: ['photo TEXT', 'city TEXT', 'region TEXT'],
};
function migrate(db) {
  for (const [table, cols] of Object.entries(COLUMNS)) {
    const have = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    for (const def of cols) {
      const name = def.split(' ')[0];
      if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${def}`);
    }
  }
}

/** Run fn inside a transaction; rolls back on throw. */
export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const json = (s, fallback = null) => {
  if (s == null) return fallback;
  try { return JSON.parse(s); } catch { return fallback; }
};
