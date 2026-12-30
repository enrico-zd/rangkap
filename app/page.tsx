import Link from "next/link";
import { Shell } from "@/components/shell";
import { Avatar, Icon, ToneTile, type Tone } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { awalBulan, rupiah, tanggal } from "@/lib/format";
import { listActivity, listPeople, paidSince, type Activity, type Person } from "@/lib/ledger";

type Todo = { id: string; username: string; label: string; note: string };

/** Catatan dan bukti pembayaran yang menunggu jawaban user ini. */
function listTodos(me: number): Todo[] {
  const debts = db()
    .prepare(
      `SELECT d.id, d.amount, d.note, d.debtor_id, u.username FROM debts d
       JOIN users u ON u.id = d.created_by
       WHERE d.status = 'pending' AND d.created_by <> :me AND (d.debtor_id = :me OR d.creditor_id = :me)
       ORDER BY d.created_at`,
    )
    .all({ me })
    .map((d) => ({
      id: String(d.id),
      username: String(d.username),
      label:
        d.debtor_id === me
          ? `${d.username} mencatat kamu berutang ${rupiah(Number(d.amount))}`
          : `${d.username} mencatat dia berutang ${rupiah(Number(d.amount))} ke kamu`,
      note: String(d.note),
    }));
  const payments = db()
    .prepare(
      `SELECT p.id, p.amount, p.note, u.username FROM payments p JOIN users u ON u.id = p.payer_id
       WHERE p.status = 'pending' AND p.payee_id = ? ORDER BY p.created_at`,
    )
    .all(me)
    .map((p) => ({
      id: String(p.id),
      username: String(p.username),
      label: `${p.username} mengirim bukti pembayaran ${rupiah(Number(p.amount))}`,
      note: String(p.note ?? "Periksa uangnya, lalu konfirmasi"),
    }));
  return [...payments, ...debts];
}

const isOpen = (p: Person) => p.balance !== 0 || p.pendingDebts > 0 || p.waitingIn > 0 || p.waitingOut > 0;

function stateOf(p: Person) {
  if (p.waitingIn > 0) return "Mengirim bukti pembayaran";
  if (p.waitingOut > 0) return "Buktimu menunggu konfirmasi";
  if (p.pendingDebts > 0) return `${p.pendingDebts} catatan menunggu persetujuan`;
  return null;
}

function Rows({ people }: { people: Person[] }) {
  return (
    <ul className="rows">
      {people.map((p) => {
        const tone = p.balance < 0 ? "out" : p.balance > 0 ? "in" : "none";
        const state = stateOf(p);
        return (
          <li key={p.id}>
            <Link href={`/orang/${p.username}`}>
              <Avatar name={p.username} tone={tone} />
              <span className="row-main">
                <strong>{p.username}</strong>
                {p.balance !== 0 && (
                  <span className="row-note">{p.balance < 0 ? "Kamu berutang" : "Berutang ke kamu"}</span>
                )}
                {state && <span className="row-state">{state}</span>}
              </span>
              {isOpen(p) ? (
                <span className={`money tone-${p.balance < 0 ? "mine" : p.balance > 0 ? "theirs" : "void"}`}>
                  {p.balance < 0 ? "−" : p.balance > 0 ? "+" : ""}
                  {rupiah(Math.abs(p.balance))}
                </span>
              ) : (
                !!p.hasHistory && <span className="cap">Lunas</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function describe(a: Activity): { tone: Tone; title: string } {
  if (a.kind === "debt")
    return a.mine
      ? { tone: "mine", title: `Kamu berutang ke ${a.other}` }
      : { tone: "theirs", title: `${a.other} berutang ke kamu` };
  if (a.kind === "payment")
    return { tone: "paid", title: a.mine ? `Kamu membayar ${a.other}` : `${a.other} membayar kamu` };
  return {
    tone: "forgiven",
    title: a.mine ? `Kamu menghapuskan hutang ${a.other}` : `${a.other} menghapuskan hutangmu`,
  };
}

function Activities({ items }: { items: Activity[] }) {
  return (
    <ul className="rows">
      {items.map((a) => {
        const { tone, title } = describe(a);
        return (
          <li key={a.kind + a.id}>
            <Link href={`/orang/${a.other}`}>
              <ToneTile tone={tone} />
              <span className="row-main">
                <strong>{title}</strong>
                <span className="row-note">
                  {a.note && `${a.note}, `}
                  <span className="date">{tanggal(a.at)}</span>
                </span>
              </span>
              <span className={`money tone-${tone}`}>{rupiah(a.amount)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function headline(owing: number, owed: number) {
  if (owing && owed) return `Kamu perlu membayar ${rupiah(owing)}, dan akan menerima ${rupiah(owed)}.`;
  if (owing) return `Kamu perlu membayar ${rupiah(owing)}.`;
  if (owed) return `Kamu akan menerima ${rupiah(owed)}.`;
  return "Semua lunas. Tidak ada hutang yang berjalan.";
}

function summarize(people: Person[]) {
  const names = people.map((p) => p.username);
  return {
    total: people.reduce((n, p) => n + Math.abs(p.balance), 0),
    names: names.length > 2 ? `${names[0]} dan ${names.length - 1} orang lain` : names.join(" dan "),
  };
}

export default async function Page() {
  const user = await requireUser();
  const people = listPeople(user.id);
  const open = people.filter(isOpen);
  const closed = people.filter((p) => !isOpen(p));
  const owed = summarize(people.filter((p) => p.balance > 0));
  const owing = summarize(people.filter((p) => p.balance < 0));
  const todos = listTodos(user.id);
  const activity = listActivity(user.id, 6);
  const month = paidSince(user.id, awalBulan());
  const both = owed.total + owing.total;

  return (
    <Shell user={user}>
      <header className="hello">
        <h1>Halo, {user.username}</h1>
        <p>{people.length ? headline(owing.total, owed.total) : "Belum ada catatan. Mulai dari hutang pertamamu."}</p>
      </header>
      <div className="home">
        <div className="home-side">
          <div className="totals">
            <section className="total-out">
              <h2>Kamu berutang</h2>
              <p>{rupiah(owing.total)}</p>
              <small>{owing.names ? `ke ${owing.names}` : "Belum ada"}</small>
            </section>
            <section className="total-in">
              <h2>Orang berutang ke kamu</h2>
              <p>{rupiah(owed.total)}</p>
              <small>{owed.names ? `dari ${owed.names}` : "Belum ada"}</small>
            </section>
          </div>

          {todos.length > 0 && (
            <section className="todo">
              <h2>Perlu jawabanmu</h2>
              <ul>
                {todos.map((t) => (
                  <li key={t.id}>
                    <Link href={`/orang/${t.username}`}>
                      <span>
                        <strong>{t.label}</strong>
                        <small>{t.note}</small>
                      </span>
                      <b>Periksa</b>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {both > 0 && (
            <section className="compare">
              <h2>Perbandingan</h2>
              <div className="split" aria-hidden="true">
                {owed.total > 0 && <span className="tone-theirs" style={{ flexGrow: owed.total }} />}
                {owing.total > 0 && <span className="tone-mine" style={{ flexGrow: owing.total }} />}
              </div>
              <p>
                {owed.total === owing.total
                  ? "Yang kamu terima dan bayar sama besar."
                  : owed.total > owing.total
                    ? `Kalau semua beres, kamu menerima ${rupiah(owed.total - owing.total)} lebih banyak.`
                    : `Kalau semua beres, kamu membayar ${rupiah(owing.total - owed.total)} lebih banyak.`}
              </p>
            </section>
          )}

          <div className="new-debt">
            <Link href="/hutang/baru" className="btn">
              <Icon name="plus" />
              Catat hutang
            </Link>
          </div>
        </div>

        <div className="home-main">
          {people.length === 0 && (
            <section className="card">
              <h2>Cara kerjanya</h2>
              <ol className="steps">
                <li>
                  <strong>Catat</strong>
                  Tulis siapa yang berutang, jumlahnya, dan untuk apa. Temanmu harus sudah punya akun.
                </li>
                <li>
                  <strong>Disetujui</strong>
                  Temanmu memeriksa. Setelah setuju, hutangnya masuk ke saldo kalian.
                </li>
                <li>
                  <strong>Lunas</strong>
                  Bayar sekaligus atau dicicil, kirim screenshot, lalu tunggu konfirmasi.
                </li>
              </ol>
            </section>
          )}
          <section className="card">
            <h2>Belum lunas</h2>
            {open.length ? (
              <Rows people={open} />
            ) : (
              <p className="empty">
                Tidak ada hutang yang berjalan. Catat yang baru kalau ada yang pinjam atau kamu meminjam.
              </p>
            )}
          </section>
          {people.length > 0 && (
            <div className="month">
              <section className="month-out">
                <h2>
                  Kamu bayar bulan ini
                  <Icon name="up" />
                </h2>
                <p>{rupiah(month.sent)}</p>
              </section>
              <section className="month-in">
                <h2>
                  Kamu terima bulan ini
                  <Icon name="down" />
                </h2>
                <p>{rupiah(month.received)}</p>
              </section>
            </div>
          )}
          {activity.length > 0 && (
            <section className="card">
              <h2>Aktivitas terbaru</h2>
              <Activities items={activity} />
            </section>
          )}
          {closed.length > 0 && (
            <details className="card">
              <summary>Riwayat ({closed.length})</summary>
              <Rows people={closed} />
            </details>
          )}
        </div>
      </div>
    </Shell>
  );
}
