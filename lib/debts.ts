import "server-only";
import { db } from "./db";

export type Debt = {
  id: string;
  debtor_id: number;
  creditor_id: number;
  created_by: number;
  debtor: string;
  creditor: string;
  amount: number;
  note: string;
  due_date: string | null;
  status: "pending" | "active" | "rejected" | "cancelled";
  reject_reason: string | null;
  created_at: string;
  responded_at: string | null;
  /** Sisa yang dihapuskan oleh yang meminjamkan. Tidak dihitung sebagai pembayaran. */
  forgiven_amount: number;
  forgiven_at: string | null;
  /** Total pembayaran yang sudah dikonfirmasi. */
  paid: number;
  /** Total pembayaran yang masih menunggu konfirmasi. */
  waiting: number;
};

export type Payment = {
  id: string;
  debt_id: string;
  amount: number;
  note: string | null;
  proof_file: string;
  proof_mime: string;
  status: "pending" | "confirmed" | "rejected";
  reject_reason: string | null;
  created_at: string;
  responded_at: string | null;
};

const SELECT = `
  SELECT d.*, a.username AS debtor, b.username AS creditor,
    COALESCE((SELECT SUM(amount) FROM payments WHERE debt_id = d.id AND status = 'confirmed'), 0) AS paid,
    COALESCE((SELECT SUM(amount) FROM payments WHERE debt_id = d.id AND status = 'pending'), 0) AS waiting
  FROM debts d
  JOIN users a ON a.id = d.debtor_id
  JOIN users b ON b.id = d.creditor_id
`;

export function listDebts(userId: number): Debt[] {
  return db()
    .prepare(`${SELECT} WHERE d.debtor_id = ? OR d.creditor_id = ? ORDER BY d.created_at DESC`)
    .all(userId, userId) as unknown as Debt[];
}

/** Mengembalikan null juga kalau user bukan salah satu pihak di hutang ini. */
export function getDebt(id: string, userId: number): Debt | null {
  const row = db()
    .prepare(`${SELECT} WHERE d.id = ? AND (d.debtor_id = ? OR d.creditor_id = ?)`)
    .get(id, userId, userId);
  return (row as unknown as Debt) ?? null;
}

export function listPayments(debtId: string): Payment[] {
  return db()
    .prepare("SELECT * FROM payments WHERE debt_id = ? ORDER BY created_at DESC")
    .all(debtId) as unknown as Payment[];
}

export function getPayment(id: string): Payment | null {
  return (db().prepare("SELECT * FROM payments WHERE id = ?").get(id) as unknown as Payment) ?? null;
}

/** Username yang pernah punya catatan hutang dengan user ini, untuk saran isian. */
export function knownPeople(userId: number): string[] {
  return db()
    .prepare(
      `SELECT DISTINCT u.username FROM debts d
       JOIN users u ON u.id = CASE WHEN d.debtor_id = ? THEN d.creditor_id ELSE d.debtor_id END
       WHERE d.debtor_id = ? OR d.creditor_id = ? ORDER BY u.username`,
    )
    .all(userId, userId, userId)
    .map((r) => String(r.username));
}

export const remaining = (d: Debt) => d.amount - d.paid - d.forgiven_amount;
export const isSettled = (d: Debt) => d.status === "active" && remaining(d) <= 0;
