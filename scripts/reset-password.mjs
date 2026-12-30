// Dipakai admin server saat ada user yang lupa password:
//   npm run reset-password -- <username>
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scryptSync } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const username = process.argv[2]?.replace(/^@/, "").toLowerCase();
if (!username) {
  console.error("Cara pakai: npm run reset-password -- <username>");
  process.exit(1);
}

const file = path.join(path.resolve(process.env.DATA_DIR ?? "data"), "rangkap.db");
if (!fs.existsSync(file)) {
  console.error(`Database tidak ditemukan di ${file}`);
  process.exit(1);
}

const conn = new DatabaseSync(file);
conn.exec("PRAGMA busy_timeout = 5000");
const user = conn.prepare("SELECT id FROM users WHERE username = ?").get(username);
if (!user) {
  console.error(`Username ${username} tidak ditemukan.`);
  process.exit(1);
}

const password = randomBytes(9).toString("base64url");
const salt = randomBytes(16);
const hash = `scrypt:${salt.toString("hex")}:${scryptSync(password, salt, 64).toString("hex")}`;
conn.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hash, user.id);
conn.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
console.log(`Password sementara untuk ${username}: ${password}`);
console.log("Minta dia menggantinya di halaman Akun setelah masuk.");
