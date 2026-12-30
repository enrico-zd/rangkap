import Link from "next/link";
import { DebtForm } from "@/components/forms";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { knownPeople } from "@/lib/debts";

export default async function Page() {
  const user = await requireUser();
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
          <DebtForm people={knownPeople(user.id)} />
        </section>
      </div>
    </Shell>
  );
}
