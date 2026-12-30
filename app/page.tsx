import Link from "next/link";
import { Shell } from "@/components/shell";
import { Avatar, Icon } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { isSettled, listDebts, remaining, type Debt } from "@/lib/debts";
import { rupiah, tanggal, today } from "@/lib/format";

/** Hal yang menunggu jawaban user ini, atau null. */
function todo(d: Debt, me: number) {
  if (d.status === "pending" && d.created_by !== me)
    return d.debtor_id === me
      ? `${d.creditor} mencatat kamu berutang ${rupiah(d.amount)}`
      : `${d.debtor} mencatat dia berutang ${rupiah(d.amount)} ke kamu`;
  if (d.status === "active" && d.waiting > 0 && d.creditor_id === me)
    return `${d.debtor} mengirim bukti pembayaran ${rupiah(d.waiting)}`;
  return null;
}

const isOpen = (d: Debt) => d.status === "pending" || (d.status === "active" && !isSettled(d));
const isLate = (d: Debt) => d.status === "active" && !isSettled(d) && !!d.due_date && d.due_date < today();

function stateOf(d: Debt) {
  if (d.status === "pending") return "Menunggu persetujuan";
  if (d.waiting > 0) return "Bukti menunggu konfirmasi";
  if (d.due_date) return `${isLate(d) ? "Lewat tempo" : "Jatuh tempo"} ${tanggal(d.due_date)}`;
  return "Belum dibayar";
}

function Rows({ debts, me }: { debts: Debt[]; me: number }) {
  return (
    <ul className="rows">
      {debts.map((d) => {
        const iOwe = d.debtor_id === me;
        const other = iOwe ? d.creditor : d.debtor;
        const open = isOpen(d);
        return (
          <li key={d.id}>
            <Link href={`/hutang/${d.id}`}>
              <Avatar name={other} tone={open ? (iOwe ? "out" : "in") : "none"} />
              <span className="row-main">
                <span className="sr-only">{iOwe ? "Kamu berutang ke " : "Berutang ke kamu: "}</span>
                <strong>{other}</strong>
                <span className="row-note">{open ? d.note : `${d.note}, ${rupiah(d.amount)}`}
                  {d.forgiven_amount > 0 && ` (${rupiah(d.forgiven_amount)} dihapuskan)`}</span>
                {open && <span className={isLate(d) ? "row-state late" : "row-state"}>{stateOf(d)}</span>}
              </span>
              {open ? (
                <span className={d.status === "pending" ? "row-sum row-sum-pending" : "row-sum"}>
                  {iOwe && "−"}
                  {rupiah(remaining(d))}
                </span>
              ) : (
                <span className={isSettled(d) ? "cap" : "cap cap-void"}>
                  {isSettled(d) ? "Lunas" : d.status === "rejected" ? "Ditolak" : "Batal"}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Jumlah sisa dan nama orangnya. Hanya hutang yang sudah disetujui yang dihitung. */
function summarize(debts: Debt[], who: (d: Debt) => string) {
  const active = debts.filter((d) => d.status === "active" && !isSettled(d));
  const names = [...new Set(active.map(who))];
  const shown = names.length > 2 ? `${names[0]} dan ${names.length - 1} orang lain` : names.join(" dan ");
  return { total: active.reduce((n, d) => n + remaining(d), 0), names: shown };
}

export default async function Page() {
  const user = await requireUser();
  const debts = listDebts(user.id);
  const open = debts.filter(isOpen);
  const closed = debts.filter((d) => !isOpen(d));
  const owed = summarize(debts.filter((d) => d.creditor_id === user.id), (d) => d.debtor);
  const owing = summarize(debts.filter((d) => d.debtor_id === user.id), (d) => d.creditor);
  const todos = debts.flatMap((d) => {
    const label = todo(d, user.id);
    return label ? [{ d, label }] : [];
  });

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
                {todos.map(({ d, label }) => (
                  <li key={d.id}>
                    <Link href={`/hutang/${d.id}`}>
                      <span>
                        <strong>{label}</strong>
                        <small>{d.note}</small>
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
              <Rows debts={open} me={user.id} />
            ) : (
              <p className="empty">Tidak ada hutang yang berjalan. Catat yang baru kalau ada yang pinjam atau kamu meminjam.</p>
            )}
          </section>
          {closed.length > 0 && (
            <details className="card">
              <summary>Riwayat ({closed.length})</summary>
              <Rows debts={closed} me={user.id} />
            </details>
          )}
        </div>
      </div>
    </Shell>
  );
}
