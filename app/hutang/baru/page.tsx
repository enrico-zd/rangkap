import Link from "next/link";
import { DebtForm } from "@/components/forms";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listPeople } from "@/lib/ledger";

export default async function Page({ searchParams }: { searchParams: Promise<{ dengan?: string | string[] }> }) {
  const user = await requireUser();
  const people = listPeople(user.id).map((p) => p.username);
  const { dengan } = await searchParams;
  return (
    <Shell user={user}>
      <div className="narrow">
        <p className="back">
          <Link href="/">
            <Icon name="back" />
            Catatan hutang
          </Link>
        </p>
        <h1>Catat hutang</h1>
        <section className="panel">
          <DebtForm people={people} other={people.find((p) => p === dengan)} />
        </section>
      </div>
    </Shell>
  );
}
