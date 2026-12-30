const TZ = "Asia/Jakarta";

export const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

export const tanggal = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: TZ });

/** Awal bulan ini di WIB, dalam ISO. */
export function awalBulan() {
  const bulan = new Date().toLocaleDateString("en-CA", { timeZone: TZ }).slice(0, 7);
  return new Date(`${bulan}-01T00:00:00+07:00`).toISOString();
}

export const waktu = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ });
