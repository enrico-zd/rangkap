import fs from "node:fs/promises";
import path from "node:path";
import { currentUser } from "@/lib/auth";
import { PROOF_DIR } from "@/lib/db";
import { getDebt, getPayment } from "@/lib/debts";

/** Bukti hanya bisa dibuka oleh dua pihak di hutang tersebut. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const payment = user && getPayment((await params).id);
  if (!user || !payment || !getDebt(payment.debt_id, user.id))
    return new Response("Tidak ditemukan", { status: 404 });

  try {
    const file = await fs.readFile(path.join(PROOF_DIR, payment.proof_file));
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": payment.proof_mime,
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'",
      },
    });
  } catch {
    return new Response("File bukti tidak ada", { status: 404 });
  }
}
