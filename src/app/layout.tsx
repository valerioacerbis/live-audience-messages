import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";

import "./globals.css";

// `next/font` scarica e ospita il font a build time: nessuna richiesta a un
// CDN esterno mentre il pubblico e' sulla rete satura del locale.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

/**
 * Metadati di base, neutri: ogni evento ha i suoi in `/e/[slug]`
 * (`generateMetadata` e `opengraph-image.tsx`). Le icone sono in `icon.png` /
 * `apple-icon.png` / `favicon.ico`: Next le collega da solo. Niente
 * `metadataBase`: su Vercel Next usa l'indirizzo di produzione per gli URL
 * assoluti delle immagini.
 */
export const metadata: Metadata = {
  title: "Messaggi sul maxischermo",
  // Condivisibile si', ma fuori dai motori di ricerca: vive una sera sola.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  // Il form non deve poter essere zoomato per sbaglio mentre si scrive.
  maximumScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="it" className={inter.variable}>
      <body className="min-h-dvh bg-stage text-ink antialiased">{children}</body>
    </html>
  );
}
