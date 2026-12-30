import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/forms";
import { AuthPage } from "@/components/shell";
import { currentUser } from "@/lib/auth";

export default async function Page() {
  if (await currentUser()) redirect("/");
  return (
    <AuthPage title="Masuk">
      <LoginForm />
      <p className="alt">
        Belum punya akun? <Link href="/daftar">Daftar</Link>
      </p>
    </AuthPage>
  );
}
