import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page narrow">
      <h1>Halaman tidak ditemukan</h1>
      <p>Catatan ini tidak ada, atau kamu bukan salah satu pihaknya.</p>
      <p>
        <Link href="/">Kembali ke daftar hutang</Link>
      </p>
    </main>
  );
}
