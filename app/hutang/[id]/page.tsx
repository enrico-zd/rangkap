import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerForm, CancelForm, ForgiveForm, PaymentForm } from "@/components/forms";
import { CopyButton } from "@/components/methods";
import { Shell } from "@/components/shell";
import { Avatar, Icon } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDebt, isSettled, listPayments, remaining, type Debt } from "@/lib/debts";
import { rupiah, tanggal } from "@/lib/format";
import { listMethods } from "@/lib/methods";

const PAYMENT_STATUS = {
  pending: "Menunggu konfirmasi",
  confirmed: "Diterima",
  rejected: "Ditolak",
} as const;

const PAYMENT_ICON = { pending: "clock", confirmed: "check", rejected: "close" } as const;

function signature(d: Debt, partyId: number) {
  if (d.created_by === partyId) return `Mencatat ${tanggal(d.created_at)}`;
  if (d.status === "active") return `Menyetujui ${tanggal(d.responded_at!)}`;
  if (d.status === "rejected") return `Menolak ${tanggal(d.responded_at!)}`;
  if (d.status === "cancelled") return "Tidak sempat menjawab";
  return "Belum menyetujui";
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const debt = getDebt((await params).id, user.id);
  if (!debt) notFound();

  const payments = listPayments(debt.id);
  const iOwe = debt.debtor_id === user.id;
  const other = iOwe ? debt.creditor : debt.debtor;
  const settled = isSettled(debt);
  const payable = remaining(debt) - debt.waiting;
  const canPay = debt.status === "active" && iOwe && payable > 0;
  // Tujuan transfer yang meminjamkan. Hanya dimuat saat masih ada yang perlu dibayar.
  const methods = debt.status === "active" && !settled ? listMethods(debt.creditor_id) : [];
  const stamp = settled
    ? "Lunas"
    : debt.status === "rejected"
      ? "Ditolak"
      : debt.status === "cancelled"
        ? "Batal"
        : null;

  return (
    <Shell user={user}>
      <div className="narrow">
        <p className="back">
          <Link href="/">
            <Icon name="back" />
            Catatan hutang
          </Link>
        </p>

        <article className={`nota ${iOwe ? "nota-out" : "nota-in"}`}>
          <div className="sheet">
            <h1>{iOwe ? `Kamu berutang ke ${other}` : `${other} berutang ke kamu`}</h1>
            <p className="amount">{rupiah(debt.amount)}</p>
            <p className="note">{debt.note}</p>
            {debt.due_date && (
              <p className="due">
                <Icon name="calendar" />
                Jatuh tempo {tanggal(debt.due_date)}
              </p>
            )}

            {debt.status === "active" && (
              <dl className="tally">
                <div>
                  <dt>Sudah dibayar</dt>
                  <dd>{rupiah(debt.paid)}</dd>
                </div>
                {debt.waiting > 0 && (
                  <div>
                    <dt>Menunggu konfirmasi</dt>
                    <dd>{rupiah(debt.waiting)}</dd>
                  </div>
                )}
                {debt.forgiven_amount > 0 && (
                  <div>
                    <dt>Dihapuskan {tanggal(debt.forgiven_at!)}</dt>
                    <dd>{rupiah(debt.forgiven_amount)}</dd>
                  </div>
                )}
                <div className="left">
                  <dt>Sisa</dt>
                  <dd>{rupiah(remaining(debt))}</dd>
                </div>
              </dl>
            )}

            <div className="signs">
              <div>
                <span className="role-name">Yang berutang</span>
                <Avatar name={debt.debtor} tone="out" />
                <strong>{debt.debtor}</strong>
                <small>{signature(debt, debt.debtor_id)}</small>
              </div>
              <div>
                <span className="role-name">Yang meminjamkan</span>
                <Avatar name={debt.creditor} tone="in" />
                <strong>{debt.creditor}</strong>
                <small>{signature(debt, debt.creditor_id)}</small>
              </div>
            </div>
            {stamp && <p className={settled ? "stamp" : "stamp stamp-void"}>{stamp}</p>}
          </div>
        </article>

        {debt.reject_reason && (
          <p className="msg msg-error">Alasan penolakan: {debt.reject_reason}</p>
        )}

        {debt.status === "pending" &&
          (debt.created_by === user.id ? (
            <section className="panel">
              <h2>Menunggu {other} menyetujui</h2>
              <p>Catatan ini baru dihitung setelah {other} setuju.</p>
              <CancelForm id={debt.id} />
            </section>
          ) : (
            <section className="panel">
              <h2>Apakah catatan ini benar?</h2>
              <p>Kalau disetujui, hutang ini berlaku untuk kalian berdua dan tidak bisa diubah lagi.</p>
              <AnswerForm kind="debt" id={debt.id} />
            </section>
          ))}

        {payments.length > 0 && (
          <section className="panel">
            <h2>Pembayaran</h2>
            <ul className="payments">
              {payments.map((p) => (
                <li key={p.id}>
                  <a href={`/bukti/${p.id}`} target="_blank" rel="noreferrer" className="thumb">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/bukti/${p.id}`} alt={`Bukti pembayaran ${rupiah(p.amount)}, buka ukuran penuh`} />
                  </a>
                  <div>
                    <strong>{rupiah(p.amount)}</strong>
                    <span className={`pay-state ${p.status}`}>
                      <Icon name={PAYMENT_ICON[p.status]} />
                      {PAYMENT_STATUS[p.status]}
                    </span>
                    <small>Dikirim {tanggal(p.created_at)}</small>
                    {p.note && <p>{p.note}</p>}
                    {p.reject_reason && <p className="late">Alasan: {p.reject_reason}</p>}
                    {p.status === "pending" && !iOwe && <AnswerForm kind="payment" id={p.id} />}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {debt.status === "active" && !iOwe && !settled && methods.length === 0 && (
          <section className="panel">
            <h2>Ke mana {other} harus transfer?</h2>
            <p>
              Kamu belum menyimpan rekening atau QRIS. <Link href="/akun#tujuan">Tambah tujuan transfer</Link> supaya
              langsung tampil di halaman bayarnya.
            </p>
          </section>
        )}

        {debt.status === "active" && !iOwe && !settled && (
          <section className="panel">
            <h2>Merelakan sisanya?</h2>
            {debt.waiting > 0 ? (
              <p>Jawab dulu bukti pembayaran yang menunggu, baru sisa hutang bisa dihapuskan.</p>
            ) : (
              <>
                <p>Sisa {rupiah(remaining(debt))} akan dicatat sebagai dihapuskan, bukan dibayar.</p>
                <ForgiveForm id={debt.id} amount={rupiah(remaining(debt))} name={other} />
              </>
            )}
          </section>
        )}

        {canPay && (
          <section className="panel">
            <h2>Bayar hutang</h2>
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
                      <strong>Sisa hutang</strong>
                      <span className="number">{rupiah(payable)}</span>
                    </div>
                    <CopyButton value={String(payable)} label="jumlah" />
                  </li>
                </ul>
                <p className="hint">Sebelum mengirim, pastikan nama penerima di aplikasi bank sama dengan yang tertulis di sini.</p>
              </>
            ) : (
              <p>{other} belum menyimpan rekening atau QRIS. Tanyakan langsung ke dia.</p>
            )}
            <h3>2. Kirim buktinya</h3>
            <p>Sisa berkurang setelah {other} mengonfirmasi.</p>
            {/* key: isian kembali kosong setelah pembayaran terkirim */}
            <PaymentForm key={`${payments.length}-${payable}`} id={debt.id} left={payable} />
          </section>
        )}
      </div>
    </Shell>
  );
}
