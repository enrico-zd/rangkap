import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Rangkap",
    short_name: "Rangkap",
    description: "Catatan hutang yang disetujui dua pihak.",
    lang: "id",
    start_url: "/",
    display: "standalone",
    background_color: "#edf1f7",
    theme_color: "#edf1f7",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
