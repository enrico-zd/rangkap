import Link from "next/link";
import { Shell } from "@/components/shell";
import { Avatar, Icon } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { rupiah } from "@/lib/format";
import { listPeople, type Person } from "@/lib/ledger";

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
                {p.balance !== 0 && <span className="row-note">{p.balance < 0 ? "Kamu berutang" : "Berutang ke kamu"}</span>}
                {state && <span className="row-state">{state}</span>}
              </span>
              {isOpen(p) ? (
                <span className={p.balance === 0 ? "row-sum row-sum-pending" : "row-sum"}>
                  {p.balance < 0 && "−"}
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

  return (
    <Shell user={user}>
      <h1 className="sr-only">Catatan hutang</h1>
      <div className="home">
        <div className="home-side">
          <div className="totals">
            <section className="total-out">
              <h2>Kamu berutang</h2>
              <p>{rupiah(owing.total)}</p>
            </section>
            <section className="total-in">
              <h2>Orang berutang ke kamu</h2>
              <p>{rupiah(owed.total)}</p>
              <small>{owed.names || "Belum ada"}</small>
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

          <div className="new-debt">
            <Link href="/hutang/baru" className="btn">
              <Icon name="plus" />
              Catat hutang
            </Link>
          </div>
        </div>

        <div className="home-main">
          <section className="card">
            <h2>Belum lunas</h2>
            {open.length ? (
              <Rows people={open} />
            ) : (
              <p className="empty">Tidak ada hutang yang berjalan. Catat yang baru kalau ada yang pinjam atau kamu meminjam.</p>
            )}
          </section>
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
