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
  payer_id      INTEGER NOT NULL REFERENCES users(id),
  payee_id      INTEGER NOT NULL REFERENCES users(id),
  amount        INTEGER NOT NULL CHECK (amount > 0),
  note          TEXT,
  proof_file    TEXT NOT NULL,
  proof_mime    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'confirmed', 'rejected')),
  reject_reason TEXT,
  created_at    TEXT NOT NULL,
  responded_at  TEXT,
  CHECK (payer_id <> payee_id)
);
CREATE INDEX IF NOT EXISTS payments_payer ON payments(payer_id);
CREATE INDEX IF NOT EXISTS payments_payee ON payments(payee_id);

-- Sisa saldo yang direlakan oleh yang meminjamkan.
CREATE TABLE IF NOT EXISTS forgiveness (
  id          TEXT PRIMARY KEY,
  debtor_id   INTEGER NOT NULL REFERENCES users(id),
  creditor_id INTEGER NOT NULL REFERENCES users(id),
  amount      INTEGER NOT NULL CHECK (amount > 0),
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS forgiveness_debtor ON forgiveness(debtor_id);
CREATE INDEX IF NOT EXISTS forgiveness_creditor ON forgiveness(creditor_id);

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
  url        TEXT NOT NULL,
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

const VERSION = 1;

/**
 * Versi 0 -> 1: pembayaran, penghapusan sisa, dan notifikasi tidak lagi menempel ke satu hutang,
 * tapi ke pasangan orangnya, supaya hutang bisa digabung menjadi satu saldo.
 * Salinan database lama disimpan di rangkap-sebelum-saldo.db.
 */
function migrate(conn: DatabaseSync) {
  if (Number(conn.prepare("PRAGMA user_version").get()?.user_version) >= VERSION) return;
  const columns = (table: string) => conn.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  const debts = columns("debts");
  if (!debts.length) return; // database baru, cukup SCHEMA

  const backup = path.join(DATA_DIR, "rangkap-sebelum-saldo.db");
  if (!fs.existsSync(backup)) conn.prepare("VACUUM INTO ?").run(backup);

  conn.exec("BEGIN IMMEDIATE");
  try {
    conn.exec(`
      ALTER TABLE payments RENAME TO payments_old;
      DROP INDEX IF EXISTS payments_debt;
      ${/CREATE TABLE IF NOT EXISTS payments \([\s\S]*?\n\);/.exec(SCHEMA)![0]}
      INSERT INTO payments (id, payer_id, payee_id, amount, note, proof_file, proof_mime, status, reject_reason, created_at, responded_at)
        SELECT p.id, d.debtor_id, d.creditor_id, p.amount, p.note, p.proof_file, p.proof_mime, p.status, p.reject_reason, p.created_at, p.responded_at
        FROM payments_old p JOIN debts d ON d.id = p.debt_id;
      DROP TABLE payments_old;
      ${/CREATE TABLE IF NOT EXISTS forgiveness \([\s\S]*?\n\);/.exec(SCHEMA)![0]}
    `);
    if (debts.includes("forgiven_amount"))
      conn.exec(`
        INSERT INTO forgiveness (id, debtor_id, creditor_id, amount, created_at)
          SELECT id, debtor_id, creditor_id, forgiven_amount, COALESCE(forgiven_at, responded_at, created_at)
          FROM debts WHERE forgiven_amount > 0;
      `);
    if (columns("notifications").length)
      conn.exec(`
        ALTER TABLE notifications RENAME TO notifications_old;
        DROP INDEX IF EXISTS notifications_user;
        ${/CREATE TABLE IF NOT EXISTS notifications \([\s\S]*?\n\);/.exec(SCHEMA)![0]}
        INSERT INTO notifications (id, user_id, url, text, created_at, read_at)
          SELECT n.id, n.user_id, '/orang/' || u.username, n.text, n.created_at, n.read_at
          FROM notifications_old n JOIN debts d ON d.id = n.debt_id
          JOIN users u ON u.id = IIF(d.debtor_id = n.user_id, d.creditor_id, d.debtor_id);
        DROP TABLE notifications_old;
      `);
    conn.exec(`PRAGMA user_version = ${VERSION}`);
    conn.exec("COMMIT");
  } catch (e) {
    conn.exec("ROLLBACK");
    throw e;
  }
}

const store = globalThis as unknown as { rangkapDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (!store.rangkapDb) {
    fs.mkdirSync(PROOF_DIR, { recursive: true });
    const conn = new DatabaseSync(path.join(DATA_DIR, "rangkap.db"));
    conn.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    migrate(conn);
    conn.exec(SCHEMA);
    conn.exec(`PRAGMA user_version = ${VERSION}`);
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
