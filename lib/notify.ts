import "server-only";
import fs from "node:fs";
import path from "node:path";
import { after } from "next/server";
import * as webpush from "web-push";
import { DATA_DIR, db, now } from "./db";
import { waktu } from "./format";

export type NotificationItem = { id: number; debtId: string; text: string; when: string; unread: boolean };

type Keys = { publicKey: string; privateKey: string };
const store = globalThis as unknown as { rangkapVapid?: Keys };

/** Kunci push dibuat sekali lalu disimpan di folder data. Kalau hilang, user harus mengaktifkan push lagi. */
function vapid(): Keys {
  if (!store.rangkapVapid) {
    const file = path.join(DATA_DIR, "vapid.json");
    db(); // memastikan folder data sudah ada
    if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(webpush.generateVAPIDKeys()), { mode: 0o600 });
    store.rangkapVapid = JSON.parse(fs.readFileSync(file, "utf8")) as Keys;
  }
  return store.rangkapVapid;
}

export const pushPublicKey = () => vapid().publicKey;

// Server hanya boleh mengirim ke layanan push milik browser, bukan ke alamat sembarang dari user.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /\.push\.services\.mozilla\.com$/,
  /\.push\.apple\.com$/,
  /\.notify\.windows\.com$/,
];

export function validPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && PUSH_HOSTS.some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}

async function sendPush(userId: number, debtId: string, text: string) {
  const subs = db()
    .prepare(
      `SELECT p.endpoint, p.p256dh, p.auth FROM push_subscriptions p
       JOIN sessions s ON s.token_hash = p.session_hash
       WHERE s.user_id = ? AND s.expires_at > ?`,
    )
    .all(userId, now()) as unknown as { endpoint: string; p256dh: string; auth: string }[];
  const payload = JSON.stringify({ title: "Rangkap", body: text, url: `/hutang/${debtId}` });

  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
          vapidDetails: { subject: process.env.PUSH_CONTACT ?? "mailto:admin@example.com", ...vapid() },
          TTL: 24 * 3600,
          timeout: 10_000,
        });
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // 404/410: user mencabut izin atau menghapus browser, jadi langganannya sudah mati.
        if (status === 404 || status === 410)
          db().prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(s.endpoint);
        else console.error("Push gagal dikirim:", status ?? (e as Error).message);
      }
    }),
  );
}

/** Simpan ke lonceng, lalu kirim push setelah respons selesai supaya user tidak ikut menunggu. */
export function notify(userId: number, debtId: string, text: string) {
  db()
    .prepare("INSERT INTO notifications (user_id, debt_id, text, created_at) VALUES (?, ?, ?, ?)")
    .run(userId, debtId, text, now());
  after(() => sendPush(userId, debtId, text));
}

export function listNotifications(userId: number): { items: NotificationItem[]; unread: number } {
  const rows = db()
    .prepare("SELECT id, debt_id, text, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30")
    .all(userId);
  const count = db()
    .prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL")
    .get(userId);
  return {
    unread: Number(count?.n ?? 0),
    items: rows.map((r) => ({
      id: Number(r.id),
      debtId: String(r.debt_id),
      text: String(r.text),
      when: waktu(String(r.created_at)),
      unread: r.read_at === null,
    })),
  };
}
