const TZ = "Asia/Jakarta";

export const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

export const tanggal = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: TZ });

export const waktu = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ });

/** Tanggal hari ini di WIB, format YYYY-MM-DD. */
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });
