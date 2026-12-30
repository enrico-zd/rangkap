"use server";

import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  currentSessionHash,
  endSession,
  hashPassword,
  loginBlocked,
  loginFailed,
  loginSucceeded,
  requireUser,
  startSession,
  verifyPassword,
} from "./auth";
import { db, now, PROOF_DIR, transaction } from "./db";
import { getDebt, getPayment, getPerson } from "./ledger";
import { rupiah } from "./format";
import { getMethod, listMethods, MAX_METHODS, QRIS_DIR } from "./methods";
import { notify, validPushEndpoint } from "./notify";

export type FormState = { error?: string; ok?: string };

const MAX_AMOUNT = 1_000_000_000_000;
const MAX_PROOF = 5 * 1024 * 1024;

const newId = () => randomBytes(9).toString("base64url");
const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
};
const secret = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};
const usernameOf = (fd: FormData, key = "username") => text(fd, key).replace(/^@/, "").toLowerCase();
const amountOf = (fd: FormData) => Number(text(fd, "amount").replace(/\D/g, ""));

function passwordProblem(pw: string) {
  if (pw.length < 8) return "Password minimal 8 karakter.";
  if (pw.length > 200) return "Password maksimal 200 karakter.";
  return null;
}

function amountProblem(n: number) {
  if (!Number.isSafeInteger(n) || n <= 0) return "Isi jumlahnya dulu, lebih dari Rp0.";
  if (n > MAX_AMOUNT) return `Jumlah maksimal ${rupiah(MAX_AMOUNT)}.`;
  return null;
}

/* ---------- Akun ---------- */

export async function register(_: FormState, fd: FormData): Promise<FormState> {
  const username = usernameOf(fd);
  const password = secret(fd, "password");
  if (!/^[a-z0-9_.]{3,20}$/.test(username))
    return { error: "Username 3–20 karakter: huruf, angka, titik, atau garis bawah." };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (password !== secret(fd, "confirm")) return { error: "Kedua password belum sama." };

  const hash = await hashPassword(password);
  const res = db()
    .prepare("INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
    .run(username, hash, now());
  if (!res.changes) return { error: `Username ${username} sudah dipakai. Coba yang lain.` };

  await startSession(Number(res.lastInsertRowid), fd.get("remember") === "on");
  redirect("/");
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const username = usernameOf(fd);
  if (loginBlocked(username)) return { error: "Terlalu banyak percobaan. Coba lagi 5 menit lagi." };

  const row = db().prepare("SELECT id, password_hash FROM users WHERE username = ?").get(username);
  if (!row || !(await verifyPassword(secret(fd, "password"), String(row.password_hash)))) {
    loginFailed(username);
    return { error: "Username atau password salah." };
  }
  loginSucceeded(username);
  await startSession(Number(row.id), fd.get("remember") === "on");
  redirect("/");
}

export async function logout() {
  await endSession();
  redirect("/masuk");
}

export async function changePassword(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const row = db().prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id);
  if (!row || !(await verifyPassword(secret(fd, "current"), String(row.password_hash))))
    return { error: "Password sekarang salah." };
  const password = secret(fd, "password");
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (password !== secret(fd, "confirm")) return { error: "Kedua password baru belum sama." };

  const hash = await hashPassword(password);
  const session = await currentSessionHash();
  transaction((conn) => {
    conn.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, user.id);
    conn.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?").run(user.id, session);
  });
  return { ok: "Password diganti. Perangkat lain sudah dikeluarkan." };
}

/* ---------- Hutang ---------- */

/** Kalimat saldo terbaru, dilihat dari sisi penerima notifikasi. */
function balanceText(viewer: number, other: { id: number; username: string }) {
  const balance = getPerson(viewer, other.id)?.balance ?? 0;
  if (balance === 0) return "Sekarang kalian lunas.";
  return balance < 0
    ? `Saldo sekarang: kamu berutang ${rupiah(-balance)}.`
    : `Saldo sekarang: ${other.username} berutang ${rupiah(balance)} ke kamu.`;
}

export async function createDebt(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const role = text(fd, "role");
  const otherName = usernameOf(fd, "other");
  const amount = amountOf(fd);
  const note = text(fd, "note");

  if (role !== "debtor" && role !== "creditor") return { error: "Pilih dulu siapa yang berutang." };
  if (!otherName) return { error: "Isi username orangnya." };
  if (otherName === user.username) return { error: "Tidak bisa mencatat hutang dengan diri sendiri." };
  const other = db().prepare("SELECT id FROM users WHERE username = ?").get(otherName);
  if (!other) return { error: `Username ${otherName} tidak ditemukan. Pastikan dia sudah mendaftar.` };
  const problem = amountProblem(amount);
  if (problem) return { error: problem };
  if (!note) return { error: "Tulis hutang ini untuk apa." };
  if (note.length > 200) return { error: "Keterangan maksimal 200 karakter." };

  const id = newId();
  const otherId = Number(other.id);
  db()
    .prepare(
      `INSERT INTO debts (id, debtor_id, creditor_id, created_by, amount, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      role === "debtor" ? user.id : otherId,
      role === "debtor" ? otherId : user.id,
      user.id,
      amount,
      note,
      now(),
    );
  notify(
    otherId,
    `/orang/${user.username}`,
    role === "creditor"
      ? `${user.username} mencatat kamu berutang ${rupiah(amount)} untuk ${note}. Periksa dan jawab.`
      : `${user.username} mencatat dia berutang ${rupiah(amount)} ke kamu untuk ${note}. Periksa dan jawab.`,
  );
  redirect(`/orang/${otherName}`);
}

/** Disetujui atau ditolak oleh pihak yang TIDAK membuat catatan. */
export async function respondDebt(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const debt = getDebt(text(fd, "id"), user.id);
  if (!debt || debt.created_by === user.id) return { error: "Kamu tidak bisa menjawab catatan ini." };
  const approve = fd.get("answer") === "approve";
  const reason = text(fd, "reason").slice(0, 200);
  if (!approve && !reason) return { error: "Tulis alasan penolakan supaya dia tahu apa yang salah." };

  const res = db()
    .prepare("UPDATE debts SET status = ?, reject_reason = ?, responded_at = ? WHERE id = ? AND status = 'pending'")
    .run(approve ? "active" : "rejected", approve ? null : reason, now(), debt.id);
  if (res.changes)
    notify(
      debt.created_by,
      `/orang/${user.username}`,
      approve
        ? `${user.username} menyetujui hutang ${rupiah(debt.amount)} untuk ${debt.note}. ${balanceText(debt.created_by, user)}`
        : `${user.username} menolak hutang ${rupiah(debt.amount)} untuk ${debt.note}: ${reason}`,
    );
  revalidatePath("/", "layout");
  return res.changes ? {} : { error: "Catatan ini sudah dijawab atau dibatalkan." };
}

export async function cancelDebt(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const res = db()
    .prepare(
      "UPDATE debts SET status = 'cancelled', responded_at = ? WHERE id = ? AND created_by = ? AND status = 'pending'",
    )
    .run(now(), text(fd, "id"), user.id);
  const debt = getDebt(text(fd, "id"), user.id);
  if (res.changes && debt)
    notify(
      debt.debtor_id === user.id ? debt.creditor_id : debt.debtor_id,
      `/orang/${user.username}`,
      `${user.username} membatalkan catatan hutang ${rupiah(debt.amount)} untuk ${debt.note}.`,
    );
  revalidatePath("/", "layout");
  return res.changes ? {} : { error: "Catatan ini sudah dijawab, jadi tidak bisa dibatalkan." };
}

/* ---------- Pelunasan ---------- */

/** Cek isi file, bukan nama atau tipe yang dikirim browser. */
function imageType(b: Buffer): { mime: string; ext: string } | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return { mime: "image/png", ext: "png" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP")
    return { mime: "image/webp", ext: "webp" };
  return null;
}

async function readImage(
  file: FormDataEntryValue | null,
  missing: string,
): Promise<{ error: string } | { bytes: Buffer; mime: string; ext: string }> {
  if (!(file instanceof File) || file.size === 0) return { error: missing };
  if (file.size > MAX_PROOF) return { error: "Ukuran gambar maksimal 5 MB." };
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = imageType(bytes);
  if (!type) return { error: "File harus berupa gambar PNG, JPG, atau WebP." };
  return { bytes, ...type };
}

export async function submitPayment(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const amount = amountOf(fd);
  const note = text(fd, "note").slice(0, 200);
  const proof = fd.get("proof");

  const other = getPerson(user.id, usernameOf(fd, "other"));
  if (!other || other.balance >= 0) return { error: "Kamu tidak punya hutang yang perlu dibayar ke orang ini." };
  const problem = amountProblem(amount);
  if (problem) return { error: problem };
  const image = await readImage(proof, "Lampirkan screenshot bukti pembayaran.");
  if ("error" in image) return image;

  const id = newId();
  const file = `${id}.${image.ext}`;
  const target = path.join(/* turbopackIgnore: true */ PROOF_DIR, file);
  await fs.writeFile(target, image.bytes);

  let error: string | undefined;
  try {
    // Sisa dihitung ulang di dalam transaksi supaya dua kiriman bersamaan tidak melebihi saldo.
    error = transaction((conn) => {
      const fresh = getPerson(user.id, other.id)!;
      const left = -fresh.balance - fresh.waitingOut;
      if (left <= 0) return "Tidak ada sisa yang perlu dibayar.";
      if (amount > left) return `Jumlahnya melebihi sisa hutang, ${rupiah(left)}.`;
      conn
        .prepare(
          `INSERT INTO payments (id, payer_id, payee_id, amount, note, proof_file, proof_mime, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(id, user.id, other.id, amount, note || null, file, image.mime, now());
    });
  } catch (e) {
    await fs.rm(target, { force: true });
    throw e;
  }
  if (error) {
    await fs.rm(target, { force: true });
    return { error };
  }
  notify(other.id, `/orang/${user.username}`, `${user.username} mengirim bukti pembayaran ${rupiah(amount)}. Periksa uangnya, lalu konfirmasi.`);
  revalidatePath("/", "layout");
  return {};
}

export async function respondPayment(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const payment = getPayment(text(fd, "id"), user.id);
  if (!payment || payment.payee_id !== user.id)
    return { error: "Hanya penerima uang yang bisa mengonfirmasi pembayaran." };
  const approve = fd.get("answer") === "approve";
  const reason = text(fd, "reason").slice(0, 200);
  if (!approve && !reason) return { error: "Tulis alasan penolakan supaya dia tahu apa yang salah." };

  const res = db()
    .prepare("UPDATE payments SET status = ?, reject_reason = ?, responded_at = ? WHERE id = ? AND status = 'pending'")
    .run(approve ? "confirmed" : "rejected", approve ? null : reason, now(), payment.id);
  if (res.changes) {
    const base = `${user.username} ${approve ? "mengonfirmasi" : "menolak"} pembayaranmu ${rupiah(payment.amount)}`;
    notify(
      payment.payer_id,
      `/orang/${user.username}`,
      approve ? `${base}. ${balanceText(payment.payer_id, user)}` : `${base}: ${reason}`,
    );
  }
  revalidatePath("/", "layout");
  return res.changes ? {} : { error: "Pembayaran ini sudah dijawab." };
}

/** Yang meminjamkan merelakan seluruh saldo. Dicatat terpisah dari pembayaran. */
export async function forgiveBalance(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = usernameOf(fd, "other");
  const seen = Number(text(fd, "amount"));
  const result = transaction((conn): FormState & { debtor?: number } => {
    const other = getPerson(user.id, name);
    if (!other || other.balance <= 0) return { error: "Tidak ada saldo yang bisa dihapuskan." };
    if (other.waitingIn > 0) return { error: "Jawab dulu bukti pembayaran yang masih menunggu." };
    // Saldo bisa berubah sejak halaman dibuka. Yang dihapuskan harus sama dengan yang dilihat user.
    if (other.balance !== seen) return { error: `Saldonya baru berubah menjadi ${rupiah(other.balance)}. Periksa lagi dulu.` };
    conn
      .prepare("INSERT INTO forgiveness (id, debtor_id, creditor_id, amount, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(newId(), other.id, user.id, other.balance, now());
    return { debtor: other.id };
  });
  if (result.debtor)
    notify(
      result.debtor,
      `/orang/${user.username}`,
      `${user.username} menghapuskan sisa hutangmu ${rupiah(seen)}. Sekarang kalian lunas.`,
    );
  revalidatePath("/", "layout");
  return { error: result.error };
}

/* ---------- Tujuan transfer ---------- */

export async function addMethod(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const kind = text(fd, "kind");
  const holder = text(fd, "holder").slice(0, 60);
  if (kind !== "account" && kind !== "qris") return { error: "Pilih jenisnya dulu." };
  if (!holder) return { error: "Isi nama pemiliknya." };
  const full = () => listMethods(user.id).length >= MAX_METHODS;
  const limit = { error: `Maksimal ${MAX_METHODS} tujuan transfer. Hapus salah satu dulu.` };
  if (full()) return limit;

  const id = newId();
  let provider = "QRIS";
  let number: string | null = null;
  let file: string | null = null;
  let mime: string | null = null;
  if (kind === "account") {
    provider = text(fd, "provider").slice(0, 30);
    if (!provider) return { error: "Isi nama bank atau e-wallet." };
    number = text(fd, "number").replace(/[\s.-]/g, "");
    if (!/^\d{6,25}$/.test(number)) return { error: "Nomor hanya boleh berisi 6–25 angka." };
  } else {
    const image = await readImage(fd.get("image"), "Pilih gambar QRIS-nya dulu.");
    if ("error" in image) return image;
    if (full()) return limit;
    file = `${id}.${image.ext}`;
    mime = image.mime;
    await fs.mkdir(QRIS_DIR, { recursive: true });
    await fs.writeFile(path.join(/* turbopackIgnore: true */ QRIS_DIR, file), image.bytes);
  }
  db()
    .prepare(
      `INSERT INTO payment_methods (id, user_id, kind, provider, holder, account_number, qris_file, qris_mime, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, user.id, kind, provider, holder, number, file, mime, now());
  revalidatePath("/", "layout");
  return {};
}

export async function removeMethod(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const method = getMethod(text(fd, "id"));
  if (!method || method.user_id !== user.id) return { error: "Tujuan transfer ini sudah tidak ada." };
  db().prepare("DELETE FROM payment_methods WHERE id = ?").run(method.id);
  if (method.qris_file) await fs.rm(path.join(/* turbopackIgnore: true */ QRIS_DIR, method.qris_file), { force: true });
  revalidatePath("/", "layout");
  return {};
}

/* ---------- Notifikasi ---------- */

export async function markNotificationsRead(upTo: number) {
  const user = await requireUser();
  if (!Number.isSafeInteger(upTo)) return;
  db()
    .prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND id <= ? AND read_at IS NULL")
    .run(now(), user.id, upTo);
  revalidatePath("/", "layout");
}

export async function savePush(json: string): Promise<FormState> {
  await requireUser();
  const session = await currentSessionHash();
  let sub: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null = null;
  try {
    if (typeof json === "string" && json.length < 4000) sub = JSON.parse(json);
  } catch {}
  const endpoint = sub?.endpoint;
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string" || !validPushEndpoint(endpoint))
    return { error: "Browser ini belum didukung." };
  transaction((conn) => {
    conn.prepare("DELETE FROM push_subscriptions WHERE session_hash = ? OR endpoint = ?").run(session, endpoint);
    conn
      .prepare("INSERT INTO push_subscriptions (endpoint, session_hash, p256dh, auth) VALUES (?, ?, ?, ?)")
      .run(endpoint, session, p256dh, auth);
  });
  revalidatePath("/", "layout");
  return {};
}

export async function removePush() {
  await requireUser();
  db().prepare("DELETE FROM push_subscriptions WHERE session_hash = ?").run(await currentSessionHash());
  revalidatePath("/", "layout");
}
