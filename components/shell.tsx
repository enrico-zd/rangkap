import Link from "next/link";
import type { ReactNode } from "react";
import { currentSessionHash, type User } from "@/lib/auth";
import { db } from "@/lib/db";
import { listNotifications, pushPublicKey } from "@/lib/notify";
import { Bell } from "./bell";
import { AutoRefresh } from "./forms";
import { Avatar } from "./ui";

export async function Shell({ user, children }: { user: User; children: ReactNode }) {
  const { items, unread } = listNotifications(user.id);
  const pushOn = !!db()
    .prepare("SELECT 1 FROM push_subscriptions WHERE session_hash = ?")
    .get(await currentSessionHash());
  return (
    <>
      <header className="top">
        <Link href="/" className="brand">
          Rangkap
        </Link>
        <div className="top-actions">
          <Bell items={items} unread={unread} pushKey={pushPublicKey()} pushOn={pushOn} />
          <Link href="/akun" className="me" aria-label={`Akun ${user.username}`}>
            <Avatar name={user.username} tone="me" />
          </Link>
        </div>
      </header>
      <main className="page">{children}</main>
      <AutoRefresh />
    </>
  );
}

export function AuthPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="auth">
      <div className="auth-intro">
        <p className="brand">Rangkap</p>
        <p>Catatan hutang yang sah kalau dua pihak setuju, dan lunas kalau ada buktinya.</p>
      </div>
      <div className="nota nota-both">
        <div className="sheet">
          <h1>{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
