"use client";

import { useRouter } from "next/navigation";
import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useState,
  type ReactNode,
  type SubmitEvent,
} from "react";
import {
  cancelDebt,
  changePassword,
  createDebt,
  forgiveBalance,
  login,
  register,
  respondDebt,
  respondPayment,
  submitPayment,
  type FormState,
} from "@/lib/actions";
import { Icon } from "./ui";

type Action = (state: FormState, fd: FormData) => Promise<FormState>;

/** Form yang isinya tetap ada kalau server menolak, dan tombolnya terkunci selama mengirim. */
export function ActionForm({
  action,
  children,
  className,
  onSend,
}: {
  action: Action;
  children: (pending: boolean) => ReactNode;
  className?: string;
  onSend?: (fd: FormData) => void;
}) {
  const [state, dispatch, pending] = useActionState(action, {});
  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget, e.nativeEvent.submitter);
    onSend?.(fd);
    startTransition(() => dispatch(fd));
  }
  return (
    <form action={dispatch} onSubmit={submit} className={className ?? "form"}>
      {children(pending)}
      <div aria-live="polite">
        {state.error && <p className="msg msg-error">{state.error}</p>}
        {state.ok && <p className="msg msg-ok">{state.ok}</p>}
      </div>
    </form>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

function RupiahInput({ id, initial }: { id: string; initial?: number }) {
  const show = (digits: string) => (digits ? Number(digits).toLocaleString("id-ID") : "");
  const [value, setValue] = useState(show(String(initial ?? "")));
  return (
    <div className="rupiah">
      <span aria-hidden="true">Rp</span>
      <input
        id={id}
        name="amount"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        required
        value={value}
        onChange={(e) => setValue(show(e.target.value.replace(/\D/g, "").slice(0, 13)))}
      />
    </div>
  );
}

/* ---------- Akun ---------- */

const SAVED = "rangkap_akun";

function savedAccounts(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED) ?? "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}

function saveAccounts(list: string[]) {
  try {
    localStorage.setItem(SAVED, JSON.stringify(list.slice(0, 5)));
  } catch {}
}

function rememberAccount(fd: FormData) {
  if (fd.get("remember") !== "on") return;
  const name = String(fd.get("username") ?? "").trim().replace(/^@/, "").toLowerCase();
  if (name) saveAccounts([name, ...savedAccounts().filter((x) => x !== name)]);
}

function Remember() {
  return (
    <label className="check">
      <input type="checkbox" name="remember" defaultChecked />
      <span>Ingat akun ini di perangkat ini selama 30 hari</span>
    </label>
  );
}

export function LoginForm() {
  const [accounts, setAccounts] = useState<string[]>([]);
  const [username, setUsername] = useState("");
  useEffect(() => {
    const list = savedAccounts();
    setAccounts(list);
    if (list[0]) setUsername((u) => u || list[0]);
  }, []);

  function forget(name: string) {
    const next = accounts.filter((x) => x !== name);
    saveAccounts(next);
    setAccounts(next);
    if (username === name) setUsername("");
  }

  return (
    <ActionForm action={login} onSend={rememberAccount}>
      {(pending) => (
        <>
          {accounts.length > 0 && (
            <ul className="accounts" aria-label="Akun tersimpan">
              {accounts.map((name) => (
                <li key={name} data-active={name === username}>
                  <button type="button" onClick={() => setUsername(name)}>
                    {name}
                  </button>
                  <button type="button" onClick={() => forget(name)} aria-label={`Lupakan akun ${name}`}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Field label="Username">
            {(id) => (
              <input
                id={id}
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            )}
          </Field>
          <Field label="Password">
            {(id) => <input id={id} name="password" type="password" autoComplete="current-password" required />}
          </Field>
          <Remember />
          <button className="btn" disabled={pending}>
            {pending ? "Memeriksa…" : "Masuk"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function RegisterForm() {
  return (
    <ActionForm action={register} onSend={rememberAccount}>
      {(pending) => (
        <>
          <Field label="Username" hint="3–20 karakter. Teman memakai username ini untuk mencatat hutang denganmu.">
            {(id) => (
              <input
                id={id}
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={20}
                required
              />
            )}
          </Field>
          <Field label="Password" hint="Minimal 8 karakter.">
            {(id) => (
              <input id={id} name="password" type="password" autoComplete="new-password" minLength={8} required />
            )}
          </Field>
          <Field label="Ulangi password">
            {(id) => <input id={id} name="confirm" type="password" autoComplete="new-password" required />}
          </Field>
          <Remember />
          <button className="btn" disabled={pending}>
            {pending ? "Mendaftarkan…" : "Daftar"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function PasswordForm({ username }: { username: string }) {
  return (
    <ActionForm action={changePassword}>
      {(pending) => (
        <>
          <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
          <Field label="Password sekarang">
            {(id) => <input id={id} name="current" type="password" autoComplete="current-password" required />}
          </Field>
          <Field label="Password baru" hint="Minimal 8 karakter.">
            {(id) => (
              <input id={id} name="password" type="password" autoComplete="new-password" minLength={8} required />
            )}
          </Field>
          <Field label="Ulangi password baru">
            {(id) => <input id={id} name="confirm" type="password" autoComplete="new-password" required />}
          </Field>
          <button className="btn" disabled={pending}>
            {pending ? "Menyimpan…" : "Ganti password"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

/* ---------- Hutang ---------- */

export function DebtForm({ people, other }: { people: string[]; other?: string }) {
  const [role, setRole] = useState<"debtor" | "creditor">("creditor");
  const listId = useId();
  return (
    <ActionForm action={createDebt}>
      {(pending) => (
        <>
          <fieldset className="roles">
            <legend>Siapa yang berutang?</legend>
            <label className="role role-in">
              <input
                type="radio"
                name="role"
                value="creditor"
                checked={role === "creditor"}
                onChange={() => setRole("creditor")}
              />
              <span>Dia berutang ke saya</span>
            </label>
            <label className="role role-out">
              <input
                type="radio"
                name="role"
                value="debtor"
                checked={role === "debtor"}
                onChange={() => setRole("debtor")}
              />
              <span>Saya berutang ke dia</span>
            </label>
          </fieldset>
          <Field
            label={role === "creditor" ? "Username yang berutang" : "Username yang meminjamkan"}
            hint="Dia harus sudah punya akun, dan akan diminta menyetujui catatan ini."
          >
            {(id) => (
              <>
                <input
                  id={id}
                  name="other"
                  list={listId}
                  defaultValue={other}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
                <datalist id={listId}>
                  {people.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field label="Jumlah">{(id) => <RupiahInput id={id} />}</Field>
          <Field label="Untuk apa">
            {(id) => (
              <input id={id} name="note" maxLength={200} placeholder="Contoh: patungan sewa villa" required />
            )}
          </Field>
          <button className="btn" disabled={pending}>
            {pending ? "Mengirim…" : "Kirim untuk disetujui"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

/** Setujui dengan satu tombol; menolak wajib menulis alasan. */
export function AnswerForm({ kind, id }: { kind: "debt" | "payment"; id: string }) {
  const [rejecting, setRejecting] = useState(false);
  const approveLabel = kind === "debt" ? "Setujui hutang" : "Konfirmasi diterima";
  return (
    <ActionForm action={kind === "debt" ? respondDebt : respondPayment} className="answer">
      {(pending) => (
        <>
          <input type="hidden" name="id" value={id} />
          {rejecting ? (
            <>
              <Field label="Apa yang tidak sesuai?">
                {(fid) => (
                  <input
                    id={fid}
                    name="reason"
                    maxLength={200}
                    autoFocus
                    required
                    placeholder={kind === "debt" ? "Contoh: jumlahnya seharusnya 150 ribu" : "Contoh: transfer belum masuk"}
                  />
                )}
              </Field>
              <div className="row">
                <button className="btn btn-danger" name="answer" value="reject" disabled={pending}>
                  {pending ? "Mengirim…" : "Kirim penolakan"}
                </button>
                <button type="button" className="btn btn-plain" onClick={() => setRejecting(false)}>
                  Kembali
                </button>
              </div>
            </>
          ) : (
            <div className="row">
              <button className="btn" name="answer" value="approve" disabled={pending}>
                <Icon name="check" />
                {pending ? "Menyimpan…" : approveLabel}
              </button>
              <button type="button" className="btn btn-plain" onClick={() => setRejecting(true)} disabled={pending}>
                Tolak
              </button>
            </div>
          )}
        </>
      )}
    </ActionForm>
  );
}

export function CancelForm({ id }: { id: string }) {
  return (
    <ActionForm action={cancelDebt} className="answer">
      {(pending) => (
        <>
          <input type="hidden" name="id" value={id} />
          <button className="btn btn-plain" disabled={pending}>
            {pending ? "Membatalkan…" : "Batalkan catatan"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

/** Dua langkah, karena tidak bisa dibatalkan. */
export function ForgiveForm({ other, amount, label }: { other: string; amount: number; label: string }) {
  const [sure, setSure] = useState(false);
  return (
    <ActionForm action={forgiveBalance} className="answer">
      {(pending) => (
        <>
          <input type="hidden" name="other" value={other} />
          <input type="hidden" name="amount" value={amount} />
          {sure ? (
            <>
              <p>
                {other} tidak perlu membayar {label} lagi. Ini tidak bisa dibatalkan.
              </p>
              <div className="row">
                <button key="yes" className="btn btn-danger" disabled={pending}>
                  {pending ? "Menyimpan…" : `Ya, hapuskan ${label}`}
                </button>
                <button type="button" className="btn btn-plain" onClick={() => setSure(false)}>
                  Tidak jadi
                </button>
              </div>
            </>
          ) : (
            <button key="ask" type="button" className="btn btn-plain" onClick={() => setSure(true)}>
              Hapuskan sisa hutang
            </button>
          )}
        </>
      )}
    </ActionForm>
  );
}

export function PaymentForm({ other, left }: { other: string; left: number }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  return (
    <ActionForm action={submitPayment}>
      {(pending) => (
        <>
          <input type="hidden" name="other" value={other} />
          <Field label="Jumlah yang dibayar" hint="Boleh dicicil. Ubah angkanya kalau belum lunas semua.">
            {(fid) => <RupiahInput id={fid} initial={left} />}
          </Field>
          <Field label="Screenshot bukti pembayaran" hint="PNG, JPG, atau WebP. Maksimal 5 MB.">
            {(fid) => (
              <input
                id={fid}
                name="proof"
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
          {preview && <img className="preview" src={preview} alt="Pratinjau bukti pembayaran" />}
          <Field label="Catatan (boleh kosong)">
            {(fid) => <input id={fid} name="note" maxLength={200} placeholder="Contoh: transfer dari BCA" />}
          </Field>
          <button className="btn" disabled={pending}>
            <Icon name="upload" />
            {pending ? "Mengirim…" : "Kirim bukti pembayaran"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

/** Ambil data terbaru tiap 20 detik dan saat tab dibuka lagi, supaya jawaban pihak lain langsung terlihat. */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(refresh, 20_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return null;
}
