import Link from "next/link";
import { PasswordForm } from "@/components/forms";
import { MethodForm, RemoveMethodForm } from "@/components/methods";
import { Shell } from "@/components/shell";
import { Avatar, Icon } from "@/components/ui";
import { logout } from "@/lib/actions";
import { requireUser } from "@/lib/auth";
import { listMethods, MAX_METHODS } from "@/lib/methods";

export default async function Page() {
  const user = await requireUser();
  const methods = listMethods(user.id);
  return (
    <Shell user={user}>
      <div className="narrow">
        <p className="back">
          <Link href="/">
            <Icon name="back" />
            Catatan hutang
          </Link>
        </p>
        <div className="head">
          <div className="identity">
            <Avatar name={user.username} tone="me" />
            <h1>{user.username}</h1>
          </div>
          <form action={logout}>
            <button className="btn btn-plain">
              <Icon name="exit" />
              Keluar
            </button>
          </form>
        </div>
        <section className="panel" id="tujuan">
          <h2>Tujuan transfer</h2>
          <p>Ditampilkan hanya ke orang yang masih berutang ke kamu, di halaman bayar.</p>
          {methods.length > 0 && (
            <ul className="methods">
              {methods.map((m) => (
                <li key={m.id}>
                  <div>
                    <strong>{m.provider}</strong>
                    {m.account_number && <span className="number">{m.account_number}</span>}
                    <small>a.n. {m.holder}</small>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {m.kind === "qris" && <img src={`/qris/${m.id}`} alt={`QRIS a.n. ${m.holder}`} />}
                  <RemoveMethodForm id={m.id} name={m.provider} />
                </li>
              ))}
            </ul>
          )}
          {methods.length < MAX_METHODS ? (
            <details className="add" open={methods.length === 0}>
              <summary>Tambah tujuan transfer</summary>
              {/* key: form kembali kosong setelah tersimpan */}
              <MethodForm key={methods.length} />
            </details>
          ) : (
            <p className="hint">Sudah {MAX_METHODS} tujuan. Hapus salah satu untuk menambah yang baru.</p>
          )}
        </section>
        <section className="panel">
          <h2>Ganti password</h2>
          <PasswordForm username={user.username} />
        </section>
      </div>
    </Shell>
  );
}
