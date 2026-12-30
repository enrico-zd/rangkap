"use client";

import { useEffect, useRef, useState } from "react";
import { addMethod, removeMethod } from "@/lib/actions";
import { ActionForm, Field } from "./forms";
import { Icon } from "./ui";

const PROVIDERS = ["BCA", "BRI", "BNI", "Mandiri", "BSI", "CIMB Niaga", "Permata", "SeaBank", "Bank Jago", "GoPay", "OVO", "DANA", "ShopeePay"];

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    // Clipboard API hanya ada di HTTPS. Ini cadangan untuk uji coba lewat alamat http di jaringan lokal.
    const area = document.createElement("textarea");
    area.value = value;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    if (!ok) throw new Error("copy");
  }
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    clearTimeout(timer.current);
    try {
      await copyText(value);
      setState("done");
    } catch {
      setState("failed");
    }
    timer.current = setTimeout(() => setState("idle"), 2500);
  }
  return (
    <button type="button" className="btn btn-plain btn-copy" onClick={copy} aria-label={`Salin ${label}`}>
      <Icon name={state === "done" ? "check" : "copy"} />
      <span aria-live="polite">{state === "done" ? "Tersalin" : state === "failed" ? "Gagal" : "Salin"}</span>
    </button>
  );
}

export function RemoveMethodForm({ id, name }: { id: string; name: string }) {
  const [sure, setSure] = useState(false);
  return (
    <ActionForm action={removeMethod} className="answer remove">
      {(pending) => (
        <>
          <input type="hidden" name="id" value={id} />
          {sure ? (
            <div className="row">
              <button key="yes" className="btn btn-danger" disabled={pending}>
                {pending ? "Menghapus…" : `Hapus ${name}`}
              </button>
              <button type="button" className="btn btn-plain" onClick={() => setSure(false)}>
                Batal
              </button>
            </div>
          ) : (
            <button key="ask" type="button" className="btn btn-plain" onClick={() => setSure(true)} aria-label={`Hapus ${name}`}>
              Hapus
            </button>
          )}
        </>
      )}
    </ActionForm>
  );
}

export function MethodForm() {
  const [kind, setKind] = useState<"account" | "qris">("account");
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  return (
    <ActionForm action={addMethod}>
      {(pending) => (
        <>
          <fieldset className="roles">
            <legend>Jenis</legend>
            <label className="role role-neutral">
              <input type="radio" name="kind" value="account" checked={kind === "account"} onChange={() => setKind("account")} />
              <span>Rekening atau e-wallet</span>
            </label>
            <label className="role role-neutral">
              <input
                type="radio"
                name="kind"
                value="qris"
                checked={kind === "qris"}
                onChange={() => {
                  setKind("qris");
                  setPreview(null);
                }}
              />
              <span>Gambar QRIS</span>
            </label>
          </fieldset>
          {kind === "account" ? (
            <>
              <Field label="Bank atau e-wallet">
                {(id) => (
                  <>
                    <input id={id} name="provider" list={`${id}-list`} maxLength={30} autoComplete="off" placeholder="Contoh: BCA" required />
                    <datalist id={`${id}-list`}>
                      {PROVIDERS.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  </>
                )}
              </Field>
              <Field label="Nomor rekening atau nomor HP">
                {(id) => <input id={id} name="number" inputMode="numeric" autoComplete="off" maxLength={40} required />}
              </Field>
            </>
          ) : (
            <>
              <Field label="Gambar QRIS milikmu" hint="PNG, JPG, atau WebP. Maksimal 5 MB. Pastikan kodenya jelas dan tidak terpotong.">
                {(id) => (
                  <input
                    id={id}
                    name="image"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    required
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      setPreview(f ? URL.createObjectURL(f) : null);
                    }}
                  />
                )}
              </Field>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {preview && <img className="preview" src={preview} alt="Pratinjau QRIS" />}
            </>
          )}
          <Field label="Atas nama" hint="Harus sama dengan nama yang muncul saat orang mentransfer.">
            {(id) => <input id={id} name="holder" maxLength={60} autoComplete="name" required />}
          </Field>
          <button className="btn" disabled={pending}>
            {pending ? "Menyimpan…" : "Simpan"}
          </button>
        </>
      )}
    </ActionForm>
  );
}
