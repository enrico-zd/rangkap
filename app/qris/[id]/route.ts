import fs from "node:fs/promises";
import path from "node:path";
import { currentUser } from "@/lib/auth";
import { canSeeMethods, getMethod, QRIS_DIR } from "@/lib/methods";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  const method = user && getMethod((await params).id);
  if (!user || !method?.qris_file || !method.qris_mime || !canSeeMethods(user.id, method.user_id))
    return new Response("Tidak ditemukan", { status: 404 });

  try {
    const file = await fs.readFile(path.join(/* turbopackIgnore: true */ QRIS_DIR, method.qris_file));
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": method.qris_mime,
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'",
      },
    });
  } catch {
    return new Response("Gambar QRIS tidak ada", { status: 404 });
  }
}
