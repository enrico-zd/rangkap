import "@fontsource-variable/lexend";
import "@fontsource/lexend-mega/800.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Rangkap",
  description: "Catatan hutang yang disetujui dua pihak.",
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Rangkap" },
};

export const viewport: Viewport = { themeColor: "#8ecbff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
