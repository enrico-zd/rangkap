import "server-only";
import path from "node:path";
import { DATA_DIR, db } from "./db";

export const QRIS_DIR = path.join(DATA_DIR, "qris");
export const MAX_METHODS = 6;

/** Tujuan transfer milik user: rekening bank, e-wallet, atau gambar QRIS. */
export type Method = {
  id: string;
  user_id: number;
  kind: "account" | "qris";
  provider: string;
  holder: string;
  account_number: string | null;
  qris_file: string | null;
  qris_mime: string | null;
  created_at: string;
};

export function listMethods(userId: number): Method[] {
  return db()
    .prepare("SELECT * FROM payment_methods WHERE user_id = ? ORDER BY created_at")
    .all(userId) as unknown as Method[];
}

export function getMethod(id: string): Method | null {
  return (db().prepare("SELECT * FROM payment_methods WHERE id = ?").get(id) as unknown as Method) ?? null;
}

/** Pemilik, atau orang yang masih punya hutang berjalan ke pemiliknya. */
export function canSeeMethods(viewerId: number, ownerId: number) {
  if (viewerId === ownerId) return true;
  return !!db()
    .prepare(
      `SELECT 1 FROM debts d
       WHERE d.debtor_id = ? AND d.creditor_id = ? AND d.status = 'active'
         AND d.amount - d.forgiven_amount >
           (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE debt_id = d.id AND status = 'confirmed')`,
    )
    .get(viewerId, ownerId);
}
