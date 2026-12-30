import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerForm, CancelForm, ForgiveForm, PaymentForm } from "@/components/forms";
import { CopyButton } from "@/components/methods";
import { Shell } from "@/components/shell";
import { Icon, ToneTile, type Tone } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { rupiah, tanggal } from "@/lib/format";
import { getHistory, getPerson, type Entry } from "@/lib/ledger";
import { listMethods } from "@/lib/methods";

function Proof({ id, amount }: { id: string; amount: number }) {
  return (
    <a href={`/bukti/${id}`} target="_blank" rel="noreferrer" className="thumb">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/bukti/${id}`} alt={`Bukti pembayaran ${rupiah(amount)}, buka ukuran penuh`} />
    </a>
  );
}

function toneOf(e: Entry): Tone {
  if (e.delta === 0) return "void";
  if (e.kind === "debt") return e.mine ? "mine" : "theirs";
  return e.kind === "payment" ? "paid" : "forgiven";
}

/** `sign` membuat angka mengikuti arah saldo: + menambah saldo, − menguranginya. */
function Entries({ entries, other, sign }: { entries: Entry[]; other: string; sign: number }) {
  return (
    <ul className="entries">
      {entries.map((e) => {
        const who = e.mine ? "Kamu" : other;
        const tone = toneOf(e);
        let title: string;
        let label: string;
        let detail: string | null = null;
        let refused: string | null = null;
        if (e.kind === "debt") {
          title = e.debt.note;
          label = e.mine ? "Hutangmu" : `Hutang ${other}`;
          if (e.debt.status === "rejected") [label, refused] = ["Ditolak", e.debt.reject_reason];
          if (e.debt.status === "cancelled") label = "Dibatalkan";
        } else if (e.kind === "payment") {
          title = `${who} membayar`;
          label = "Dibayar";
          detail = e.payment.note;
          if (e.payment.status === "rejected") [label, refused] = ["Ditolak", e.payment.reject_reason];
        } else {
          title = `${who} menghapuskan sisa`;
          label = "Dihapuskan";
        }
        const value = e.delta * sign;
        return (
          <li key={e.id} data-kind={e.kind}>
            {e.kind === "payment" ? <Proof id={e.id} amount={e.amount} /> : <ToneTile tone={tone} />}
            <div>
              <strong>{title}</strong>
              <small>
                <span className={`tag tone-${tone}`}>{label}</span>
                <span className="date">{tanggal(e.at)}</span>
              </small>
              {detail && <small>{detail}</small>}
              {refused && <small className="late">Alasan: {refused}</small>}
            </div>
            {tone === "void" ? (
              <s className="money tone-void">{rupiah(e.amount)}</s>
            ) : (
              <span className={`money tone-${tone}`}>
                {value < 0 ? "−" : "+"}
                {rupiah(Math.abs(value))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default async function Page({ params }: { params: Promise<{ username: string }> }) {
  const user = await requireUser();
  const person = getPerson(user.id, decodeURIComponent((await params).username).toLowerCase());
  if (!person) notFound();

  const { pendingDebts, pendingPayments, current, past } = getHistory(user.id, person.id);
  const other = person.username;
  const iOwe = person.balance < 0;
  const owed = Math.abs(person.balance);
  const payable = iOwe ? owed - person.waitingOut : 0;
  const settled = person.balance === 0 && !!person.hasHistory;
  const sign = iOwe ? -1 : 1;
  const methods = person.balance !== 0 ? listMethods(iOwe ? person.id : user.id) : [];

  // Asal angka saldo, hanya ditampilkan kalau ada lebih dari satu unsur.
  const sum = (match: (e: Entry) => boolean) => current.filter(match).reduce((n, e) => n + e.delta * sign, 0);
  const parts: { name: string; tone: Tone; value: number }[] = [
    { name: `Hutang ${other} ke kamu`, tone: "theirs" as const, value: sum((e) => e.kind === "debt" && !e.mine) },
    { name: `Hutangmu ke ${other}`, tone: "mine" as const, value: sum((e) => e.kind === "debt" && e.mine) },
    { name: "Sudah dibayar", tone: "paid" as const, value: sum((e) => e.kind === "payment") },
    { name: "Dihapuskan", tone: "forgiven" as const, value: sum((e) => e.kind === "forgiveness") },
  ]
    .filter((p) => p.value !== 0)
    .sort((a, b) => b.value - a.value);

  // Bagian dari hutang yang sudah dibayar atau dihapuskan, searah dengan saldo sekarang.
  const covered = Math.max(
    0,
    -parts.filter((p) => p.tone === "paid" || p.tone === "forgiven").reduce((n, p) => n + p.value, 0),
  );
  const waiting = person.waitingIn + person.waitingOut;

  return (
    <Shell user={user}>
      <div className="person">
        <p className="back">
          <Link href="/">
            <Icon name="back" />
            Catatan hutang
          </Link>
        </p>

        <article className={`person-nota nota ${iOwe ? "nota-out" : "nota-in"}`}>
          <div className="sheet">
            <h1>
              {person.balance === 0
                ? `Kamu dan ${other} tidak punya hutang`
                : iOwe
                  ? `Kamu berutang ke ${other}`
                  : `${other} berutang ke kamu`}
            </h1>
            <p className="amount">{rupiah(owed)}</p>
            {settled && <p className="stamp">Lunas</p>}
            {parts.length > 1 && person.balance !== 0 && (
              <dl className="tally">
                {parts.map((p) => (
                  <div key={p.name} className={`tone-${p.tone}`}>
                    <dt>{p.name}</dt>
                    <dd>
                      {p.value < 0 ? "−" : "+"}
                      {rupiah(Math.abs(p.value))}
                    </dd>
                  </div>
                ))}
                <div className="total">
                  <dt>{iOwe ? "Kamu bayar" : `${other} bayar`}</dt>
                  <dd>{rupiah(owed)}</dd>
                </div>
              </dl>
            )}
            {person.balance !== 0 && (
              <div className="progress">
                <div className="bar" aria-hidden="true">
                  <span style={{ width: `${covered && Math.max(2, Math.round((covered / (covered + owed)) * 100))}%` }} />
                </div>
                <p>
                  {rupiah(covered)} dari {rupiah(covered + owed)} {covered ? "sudah beres" : "sudah dibayar"}
                </p>
              </div>
            )}
            {waiting > 0 && (
              <p className="waiting">
                <Icon name="clock" />
                {rupiah(waiting)} menunggu konfirmasi
              </p>
            )}
          </div>
        </article>

        <div className="person-act">
          {pendingDebts.map((d) => {
            const mine = d.debtor_id === user.id;
            const statement = mine ? `Kamu berutang ke ${other}` : `${other} berutang ke kamu`;
            return (
              <section className="panel" key={d.id}>
                <h2>{d.created_by === user.id ? `Menunggu ${other} menyetujui` : "Apakah catatan ini benar?"}</h2>
                <p className="ask">
                  <strong>{rupiah(d.amount)}</strong>
                  <span>{d.note}</span>
                  <small>
                    {statement}, dicatat {tanggal(d.created_at)}
                  </small>
                </p>
                {d.created_by === user.id ? (
                  <CancelForm id={d.id} />
                ) : (
                  <>
                    <p className="hint">Kalau disetujui, langsung masuk ke saldo kalian dan tidak bisa diubah lagi.</p>
                    <AnswerForm kind="debt" id={d.id} />
                  </>
                )}
              </section>
            );
          })}

          {pendingPayments.length > 0 && (
            <section className="panel">
              <h2>Pembayaran menunggu konfirmasi</h2>
              <ul className="payments">
                {pendingPayments.map((p) => (
                  <li key={p.id}>
                    <Proof id={p.id} amount={p.amount} />
                    <div>
                      <strong>{rupiah(p.amount)}</strong>
                      <small>
                        Dari {p.payer_id === user.id ? "kamu" : other}, {tanggal(p.created_at)}
                      </small>
                      {p.note && <p>{p.note}</p>}
                      {p.payee_id === user.id ? (
                        <AnswerForm kind="payment" id={p.id} />
                      ) : (
                        <span className="pay-state pending">
                          <Icon name="clock" />
                          Menunggu {other}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {payable > 0 && (
            <section className="panel">
              <h2>Bayar sekaligus</h2>
              <h3>1. Transfer ke {other}</h3>
              {methods.length > 0 ? (
                <>
                  <ul className="methods">
                    {methods.map((m) => (
                      <li key={m.id}>
                        <div>
                          <strong>{m.provider}</strong>
                          {m.account_number && <span className="number">{m.account_number}</span>}
                          <small>a.n. {m.holder}</small>
                        </div>
                        {m.account_number && <CopyButton value={m.account_number} label={`nomor ${m.provider}`} />}
                        {m.kind === "qris" && (
                          <a href={`/qris/${m.id}`} target="_blank" rel="noreferrer" className="qris">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={`/qris/${m.id}`} alt={`QRIS a.n. ${m.holder}, buka ukuran penuh`} />
                          </a>
                        )}
                      </li>
                    ))}
                    <li>
                      <div>
                        <strong>Yang perlu dibayar</strong>
                        <span className="number">{rupiah(payable)}</span>
                      </div>
                      <CopyButton value={String(payable)} label="jumlah" />
                    </li>
                  </ul>
                  <p className="hint">
                    Sebelum mengirim, pastikan nama penerima di aplikasi bank sama dengan yang tertulis di sini.
                  </p>
                </>
              ) : (
                <p>{other} belum menyimpan rekening atau QRIS. Tanyakan langsung ke dia.</p>
              )}
              <h3>2. Kirim buktinya</h3>
              <p>Saldo berkurang setelah {other} mengonfirmasi.</p>
              {/* key: isian kembali kosong setelah pembayaran terkirim */}
              <PaymentForm key={`${pendingPayments.length}-${payable}`} other={other} left={payable} />
            </section>
          )}

          {person.balance > 0 && methods.length === 0 && (
            <section className="panel">
              <h2>Ke mana {other} harus transfer?</h2>
              <p>
                Kamu belum menyimpan rekening atau QRIS. <Link href="/akun#tujuan">Tambah tujuan transfer</Link> supaya
                langsung tampil di halaman bayarnya.
              </p>
            </section>
          )}

          {person.balance > 0 && (
            <section className="panel">
              <h2>Merelakan sisanya?</h2>
              {person.waitingIn > 0 ? (
                <p>Jawab dulu bukti pembayaran yang menunggu, baru sisa hutang bisa dihapuskan.</p>
              ) : (
                <>
                  <p>Saldo {rupiah(owed)} akan dicatat sebagai dihapuskan, bukan dibayar.</p>
                  <ForgiveForm key={owed} other={other} amount={owed} label={rupiah(owed)} />
                </>
              )}
            </section>
          )}
        </div>

        <div className="person-more">
          {current.length > 0 && (
            <section className="panel">
              <h2>{person.balance === 0 ? "Catatan terakhir" : "Rincian saldo"}</h2>
              <Entries entries={current} other={other} sign={sign} />
              {person.balance !== 0 && (
                <p className="sumline">
                  <span>Saldo</span>
                  <strong>{rupiah(owed)}</strong>
                </p>
              )}
            </section>
          )}

          {past.length > 0 && (
            <details className="card" open={current.length === 0}>
              <summary>Riwayat yang sudah lunas ({past.length})</summary>
              <Entries entries={past} other={other} sign={1} />
            </details>
          )}

          <Link href={`/hutang/baru?dengan=${encodeURIComponent(other)}`} className="btn btn-plain">
            <Icon name="plus" />
            Catat hutang dengan {other}
          </Link>
        </div>
      </div>
    </Shell>
  );
}
