import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./db";

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const COOKIE = "rangkap_sesi";
const HOUR = 3600;

export type User = { id: number; username: string };

// Format hash: scrypt:<salt hex>:<hash hex>. Samakan dengan scripts/reset-password.mjs.
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [, salt, hash] = stored.split(":");
  const expected = Buffer.from(hash, "hex");
  const actual = await scryptAsync(password, Buffer.from(salt, "hex"), 64);
  return timingSafeEqual(expected, actual);
}

// Yang disimpan di database hanya hash token, jadi isi database tidak bisa dipakai untuk login.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function startSession(userId: number, remember: boolean) {
  const token = randomBytes(32).toString("base64url");
  const seconds = remember ? 30 * 24 * HOUR : 24 * HOUR;
  const conn = db();
  conn.prepare("DELETE FROM sessions WHERE expires_at < ?").run(new Date().toISOString());
  conn
    .prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .run(hashToken(token), userId, new Date(Date.now() + seconds * 1000).toISOString());

  const https = (await headers()).get("x-forwarded-proto")?.split(",")[0] === "https";
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: https,
    path: "/",
    // Tanpa "ingat saya", cookie hilang saat browser ditutup.
    ...(remember ? { maxAge: seconds } : {}),
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  jar.delete(COOKIE);
}

/** Hash sesi yang sedang dipakai. Hanya bermakna setelah user dipastikan masuk. */
export async function currentSessionHash(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? hashToken(token) : null;
}

export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const row = db()
    .prepare(
      `SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(hashToken(token), new Date().toISOString());
  return row ? { id: Number(row.id), username: String(row.username) } : null;
});

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect("/masuk");
  return user;
}

// Pembatas percobaan login: 10 kali salah per username, lalu tunggu 5 menit.
const attempts = new Map<string, { count: number; until: number }>();
const WINDOW = 5 * 60 * 1000;

export function loginBlocked(username: string) {
  const a = attempts.get(username);
  return !!a && a.until > Date.now() && a.count >= 10;
}

export function loginFailed(username: string) {
  if (attempts.size > 10_000) attempts.clear();
  const a = attempts.get(username);
  const count = a && a.until > Date.now() ? a.count + 1 : 1;
  attempts.set(username, { count, until: Date.now() + WINDOW });
}

export const loginSucceeded = (username: string) => void attempts.delete(username);
