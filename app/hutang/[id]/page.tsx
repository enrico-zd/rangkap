import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getDebt, usernameOfId } from "@/lib/ledger";

/** Alamat versi lama, misalnya dari notifikasi push yang sudah terkirim. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const debt = getDebt((await params).id, user.id);
  if (!debt) notFound();
  redirect(`/orang/${usernameOfId(debt.debtor_id === user.id ? debt.creditor_id : debt.debtor_id)}`);
}
