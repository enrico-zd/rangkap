"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { markNotificationsRead, removePush, savePush } from "@/lib/actions";
import type { NotificationItem } from "@/lib/notify";
import { Icon } from "./ui";

export function Bell({
  items,
  unread,
  pushKey,
  pushOn,
}: {
  items: NotificationItem[];
  unread: number;
  pushKey: string;
  pushOn: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Diingat saat panel dibuka, supaya penanda "baru" tidak langsung hilang ketika ditandai terbaca.
  const [fresh, setFresh] = useState<number[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function toggle() {
    if (!open) {
      setFresh(items.filter((i) => i.unread).map((i) => i.id));
      if (unread > 0 && items[0]) void markNotificationsRead(items[0].id);
    }
    setOpen(!open);
  }

  return (
    <div className="bell" ref={root}>
      <button
        type="button"
        ref={button}
        className="bell-button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"}
      >
        <Icon name="bell" />
        {unread > 0 && <span className="bell-count">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <section className="bell-panel" aria-label="Notifikasi">
          <h2>Notifikasi</h2>
          {items.length ? (
            <ul>
              {items.map((n) => {
                const isNew = n.unread || fresh.includes(n.id);
                return (
                  <li key={n.id}>
                    <Link href={`/hutang/${n.debtId}`} onClick={() => setOpen(false)} data-new={isNew}>
                      <span>
                        {isNew && <span className="sr-only">Baru: </span>}
                        {n.text}
                      </span>
                      <small>{n.when}</small>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="empty">Belum ada. Kabar soal hutang dan pembayaranmu akan muncul di sini.</p>
          )}
          <PushSwitch pushKey={pushKey} on={pushOn} />
        </section>
      )}
    </div>
  );
}

type Support = "checking" | "ok" | "insecure" | "ios" | "none" | "denied";

function detect(): Support {
  if (!window.isSecureContext) return "insecure";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window))
    return /iPhone|iPad|iPod/.test(navigator.userAgent) ? "ios" : "none";
  return Notification.permission === "denied" ? "denied" : "ok";
}

const HELP: Partial<Record<Support, string>> = {
  insecure: "Notifikasi HP dan laptop hanya bisa aktif kalau aplikasi dibuka lewat HTTPS.",
  ios: "Di iPhone, tambahkan Rangkap ke Layar Utama lewat tombol Bagikan, lalu buka dari sana untuk mengaktifkan notifikasi.",
  none: "Browser ini tidak mendukung notifikasi.",
  denied: "Notifikasi diblokir. Izinkan lagi lewat pengaturan situs di browser.",
};

function PushSwitch({ pushKey, on }: { pushKey: string; on: boolean }) {
  const [support, setSupport] = useState<Support>("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setSupport(detect()), []);

  async function enable() {
    if ((await Notification.requestPermission()) !== "granted") {
      setSupport(detect());
      return;
    }
    await navigator.serviceWorker.register("/sw.js");
    const reg = await navigator.serviceWorker.ready;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKey });
    const saved = await savePush(JSON.stringify(sub));
    if (saved.error) throw new Error(saved.error);
  }

  async function disable() {
    const reg = await navigator.serviceWorker.getRegistration();
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
    await removePush();
  }

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await job();
    } catch {
      setError("Belum berhasil. Periksa koneksi internet, lalu coba lagi.");
    }
    setBusy(false);
  }

  if (support === "checking") return null;
  return (
    <div className="push">
      {support !== "ok" ? (
        <p>{HELP[support]}</p>
      ) : (
        <>
          <p>{on ? "Notifikasi aktif di perangkat ini." : "Dapat kabar walau Rangkap sedang ditutup."}</p>
          <button type="button" className={on ? "btn btn-plain" : "btn"} disabled={busy} onClick={() => run(on ? disable : enable)}>
            {busy ? "Sebentar…" : on ? "Matikan" : "Aktifkan notifikasi"}
          </button>
        </>
      )}
      {error && (
        <p className="late" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
