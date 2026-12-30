import Link from "next/link";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/forms";
import { AuthPage } from "@/components/shell";
import { currentUser } from "@/lib/auth";

export default async function Page() {
  if (await currentUser()) redirect("/");
  return (
    <AuthPage title="Daftar akun">
      <RegisterForm />
      <p className="alt">
        Sudah punya akun? <Link href="/masuk">Masuk</Link>
      </p>
    </AuthPage>
  );
}
