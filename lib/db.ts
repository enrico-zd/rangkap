import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

export const DATA_DIR = path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR ?? "data");
export const PROOF_DIR = path.join(DATA_DIR, "bukti");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS debts (
  id            TEXT PRIMARY KEY,
  debtor_id     INTEGER NOT NULL REFERENCES users(id),
  creditor_id   INTEGER NOT NULL REFERENCES users(id),
  created_by    INTEGER NOT NULL REFERENCES users(id),
  amount        INTEGER NOT NULL CHECK (amount > 0),
  note          TEXT NOT NULL,
  due_date      TEXT,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'active', 'rejected', 'cancelled')),
  reject_reason TEXT,
  created_at    TEXT NOT NULL,
  responded_at  TEXT,
  CHECK (debtor_id <> creditor_id)
);
CREATE INDEX IF NOT EXISTS debts_debtor ON debts(debtor_id);
CREATE INDEX IF NOT EXISTS debts_creditor ON debts(creditor_id);

CREATE TABLE IF NOT EXISTS payments (
  id            TEXT PRIMARY KEY,
  debt_id       TEXT NOT NULL REFERENCES debts(id),
  amount        INTEGER NOT NULL CHECK (amount > 0),
  note          TEXT,
  proof_file    TEXT NOT NULL,
  proof_mime    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'confirmed', 'rejected')),
  reject_reason TEXT,
  created_at    TEXT NOT NULL,
  responded_at  TEXT
);
CREATE INDEX IF NOT EXISTS payments_debt ON payments(debt_id);

CREATE TABLE IF NOT EXISTS payment_methods (
  id             TEXT PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL CHECK (kind IN ('account', 'qris')),
  provider       TEXT NOT NULL,
  holder         TEXT NOT NULL,
  account_number TEXT,
  qris_file      TEXT,
  qris_mime      TEXT,
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS payment_methods_user ON payment_methods(user_id);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  debt_id    TEXT NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  read_at    TEXT
);
CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id, id);

-- Terikat ke sesi login: saat user keluar, push di perangkat itu ikut berhenti.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint     TEXT PRIMARY KEY,
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS push_session ON push_subscriptions(session_hash);
`;

/** Menambah kolom baru ke database yang dibuat versi sebelumnya. */
function migrate(conn: DatabaseSync) {
  const columns = conn.prepare("PRAGMA table_info(debts)").all().map((c) => c.name);
  if (!columns.includes("forgiven_amount"))
    conn.exec("ALTER TABLE debts ADD COLUMN forgiven_amount INTEGER NOT NULL DEFAULT 0");
  if (!columns.includes("forgiven_at")) conn.exec("ALTER TABLE debts ADD COLUMN forgiven_at TEXT");
}

const store = globalThis as unknown as { rangkapDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (!store.rangkapDb) {
    fs.mkdirSync(PROOF_DIR, { recursive: true });
    const conn = new DatabaseSync(path.join(DATA_DIR, "rangkap.db"));
    conn.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    conn.exec(SCHEMA);
    migrate(conn);
    store.rangkapDb = conn;
  }
  return store.rangkapDb;
}

/** Jalankan beberapa query sebagai satu kesatuan. `fn` harus sinkron. */
export function transaction<T>(fn: (conn: DatabaseSync) => T): T {
  const conn = db();
  conn.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(conn);
    conn.exec("COMMIT");
    return result;
  } catch (e) {
    conn.exec("ROLLBACK");
    throw e;
  }
}

export const now = () => new Date().toISOString();
