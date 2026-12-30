import "server-only";
import { db } from "./db";

/*
 * Hutang antara dua orang digabung menjadi satu saldo.
 * Semua angka saldo dilihat dari sisi "me":
 *   positif = dia berutang ke saya, negatif = saya berutang ke dia.
 */

export type Debt = {
  id: string;
  debtor_id: number;
  creditor_id: number;
  created_by: number;
  amount: number;
  note: string;
  status: "pending" | "active" | "rejected" | "cancelled";
  reject_reason: string | null;
  created_at: string;
  responded_at: string | null;
};

export type Payment = {
  id: string;
  payer_id: number;
  payee_id: number;
  amount: number;
  note: string | null;
  proof_file: string;
  proof_mime: string;
  status: "pending" | "confirmed" | "rejected";
  reject_reason: string | null;
  created_at: string;
  responded_at: string | null;
};

type Forgiveness = { id: string; debtor_id: number; creditor_id: number; amount: number; created_at: string };

export type Person = {
  id: number;
  username: string;
  balance: number;
  /** Pembayaran dari dia yang menunggu jawaban saya. */
  waitingIn: number;
  /** Pembayaran dari saya yang menunggu jawaban dia. */
  waitingOut: number;
  /** Catatan yang belum disetujui, dari pihak mana pun. */
  pendingDebts: number;
  /** Pernah punya hutang yang disetujui. */
  hasHistory: number;
};

const PEOPLE = `
  WITH moves (other, delta, waiting_in, waiting_out, pending, history, at) AS (
    SELECT debtor_id, IIF(status = 'active', amount, 0), 0, 0, status = 'pending', status = 'active', created_at
      FROM debts WHERE creditor_id = :me
    UNION ALL
    SELECT creditor_id, IIF(status = 'active', -amount, 0), 0, 0, status = 'pending', status = 'active', created_at
      FROM debts WHERE debtor_id = :me
    UNION ALL
    SELECT payer_id, IIF(status = 'confirmed', -amount, 0), IIF(status = 'pending', amount, 0), 0, 0, 0, created_at
      FROM payments WHERE payee_id = :me
    UNION ALL
    SELECT payee_id, IIF(status = 'confirmed', amount, 0), 0, IIF(status = 'pending', amount, 0), 0, 0, created_at
      FROM payments WHERE payer_id = :me
    UNION ALL
    SELECT debtor_id, -amount, 0, 0, 0, 0, created_at FROM forgiveness WHERE creditor_id = :me
    UNION ALL
    SELECT creditor_id, amount, 0, 0, 0, 0, created_at FROM forgiveness WHERE debtor_id = :me
  )
  SELECT u.id, u.username, SUM(delta) AS balance, SUM(waiting_in) AS waitingIn, SUM(waiting_out) AS waitingOut,
    SUM(pending) AS pendingDebts, MAX(history) AS hasHistory
  FROM moves JOIN users u ON u.id = moves.other
`;

export function listPeople(me: number): Person[] {
  return db().prepare(`${PEOPLE} GROUP BY u.id ORDER BY MAX(at) DESC`).all({ me }) as unknown as Person[];
}

/** null kalau belum pernah ada catatan apa pun dengan orang ini. */
export function getPerson(me: number, other: string | number): Person | null {
  const column = typeof other === "number" ? "u.id" : "u.username";
  const row = db().prepare(`${PEOPLE} WHERE ${column} = :other GROUP BY u.id`).get({ me, other });
  return (row as unknown as Person) ?? null;
}

export function getDebt(id: string, me: number): Debt | null {
  const row = db().prepare("SELECT * FROM debts WHERE id = ? AND (debtor_id = ? OR creditor_id = ?)").get(id, me, me);
  return (row as unknown as Debt) ?? null;
}

export function getPayment(id: string, me: number): Payment | null {
  const row = db().prepare("SELECT * FROM payments WHERE id = ? AND (payer_id = ? OR payee_id = ?)").get(id, me, me);
  return (row as unknown as Payment) ?? null;
}

export const usernameOfId = (id: number) => String(db().prepare("SELECT username FROM users WHERE id = ?").get(id)?.username);

export type Entry =
  | { kind: "debt"; id: string; at: string; amount: number; delta: number; mine: boolean; debt: Debt }
  | { kind: "payment"; id: string; at: string; amount: number; delta: number; mine: boolean; payment: Payment }
  | { kind: "forgiveness"; id: string; at: string; amount: number; delta: number; mine: boolean };

/**
 * Semua catatan dengan satu orang.
 * `current` hanya berisi yang membentuk saldo sekarang, yaitu sejak terakhir kali saldonya Rp0.
 * `mine` berarti saya yang berutang, membayar, atau menghapuskan.
 */
export function getHistory(me: number, other: number) {
  const pair = [me, other, other, me] as const;
  const debts = db()
    .prepare("SELECT * FROM debts WHERE (debtor_id = ? AND creditor_id = ?) OR (debtor_id = ? AND creditor_id = ?)")
    .all(...pair) as unknown as Debt[];
  const payments = db()
    .prepare("SELECT * FROM payments WHERE (payer_id = ? AND payee_id = ?) OR (payer_id = ? AND payee_id = ?)")
    .all(...pair) as unknown as Payment[];
  const forgiven = db()
    .prepare("SELECT * FROM forgiveness WHERE (debtor_id = ? AND creditor_id = ?) OR (debtor_id = ? AND creditor_id = ?)")
    .all(...pair) as unknown as Forgiveness[];

  const entries: Entry[] = [
    ...debts
      .filter((d) => d.status !== "pending")
      .map((debt): Entry => {
        const mine = debt.debtor_id === me;
        const delta = debt.status === "active" ? (mine ? -debt.amount : debt.amount) : 0;
        return { kind: "debt", id: debt.id, at: debt.responded_at ?? debt.created_at, amount: debt.amount, delta, mine, debt };
      }),
    ...payments
      .filter((p) => p.status !== "pending")
      .map((payment): Entry => {
        const mine = payment.payer_id === me;
        const delta = payment.status === "confirmed" ? (mine ? payment.amount : -payment.amount) : 0;
        const at = payment.responded_at ?? payment.created_at;
        return { kind: "payment", id: payment.id, at, amount: payment.amount, delta, mine, payment };
      }),
    ...forgiven.map((f): Entry => {
      const mine = f.creditor_id === me;
      return { kind: "forgiveness", id: f.id, at: f.created_at, amount: f.amount, delta: mine ? -f.amount : f.amount, mine };
    }),
  ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

  let running = 0;
  let start = 0;
  entries.forEach((e, i) => {
    running += e.delta;
    if (e.delta !== 0 && running === 0) start = i + 1;
  });

  return {
    pendingDebts: debts.filter((d) => d.status === "pending"),
    pendingPayments: payments.filter((p) => p.status === "pending"),
    current: entries.slice(start),
    past: entries.slice(0, start).reverse(),
  };
}

export type Activity = {
  id: string;
  kind: "debt" | "payment" | "forgiveness";
  /** Saya yang berutang, membayar, atau menghapuskan. */
  mine: number;
  other: string;
  amount: number;
  note: string | null;
  at: string;
};

/** Kejadian terakhir dengan semua orang, yang sudah sah saja. */
export function listActivity(me: number, limit: number): Activity[] {
  return db()
    .prepare(
      `SELECT a.*, u.username AS other FROM (
         SELECT id, 'debt' AS kind, debtor_id = :me AS mine, IIF(debtor_id = :me, creditor_id, debtor_id) AS other_id,
                amount, note, COALESCE(responded_at, created_at) AS at
           FROM debts WHERE status = 'active' AND :me IN (debtor_id, creditor_id)
         UNION ALL
         SELECT id, 'payment', payer_id = :me, IIF(payer_id = :me, payee_id, payer_id), amount, note, COALESCE(responded_at, created_at)
           FROM payments WHERE status = 'confirmed' AND :me IN (payer_id, payee_id)
         UNION ALL
         SELECT id, 'forgiveness', creditor_id = :me, IIF(creditor_id = :me, debtor_id, creditor_id), amount, NULL, created_at
           FROM forgiveness WHERE :me IN (debtor_id, creditor_id)
       ) a JOIN users u ON u.id = a.other_id ORDER BY a.at DESC LIMIT :limit`,
    )
    .all({ me, limit }) as unknown as Activity[];
}

/** Uang yang benar-benar berpindah sejak tanggal tertentu. */
export function paidSince(me: number, since: string) {
  const row = db()
    .prepare(
      `SELECT COALESCE(SUM(IIF(payer_id = :me, amount, 0)), 0) AS sent, COALESCE(SUM(IIF(payee_id = :me, amount, 0)), 0) AS received
       FROM payments WHERE status = 'confirmed' AND COALESCE(responded_at, created_at) >= :since AND :me IN (payer_id, payee_id)`,
    )
    .get({ me, since });
  return { sent: Number(row?.sent), received: Number(row?.received) };
}
