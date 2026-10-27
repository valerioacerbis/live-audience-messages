/**
 * Genera il QR code da stampare o da proiettare.
 *
 *   npm run qr -- --url https://tuo-dominio.vercel.app/e/<slug>
 *   npm run qr -- --url https://tuo-dominio.vercel.app/e/<slug> --out qr.svg
 *
 * L'URL e' quello della pagina pubblica dell'evento (`/e/<slug>`): lo stesso
 * QR si scarica anche da /admin/settings, senza terminale.
 *
 * Il QR punta alla pagina del pubblico. Contro lo spam da fuori c'e'
 * Turnstile (spento di default, si accende da env).
 */

import { writeFile } from "node:fs/promises";
import QRCode from "qrcode";

function arg(flag: string, fallback: string | null = null): string | null {
  const index = process.argv.indexOf(`--${flag}`);
  return index >= 0 ? (process.argv[index + 1] ?? fallback) : fallback;
}

async function main(): Promise<void> {
  const url = arg("url", "http://localhost:3000")!;
  const out = arg("out");

  const target = new URL(url);

  // Livello H: un QR proiettato su un maxischermo puo' essere letto di
  // sbieco, da lontano e con le luci addosso. La ridondanza serve.
  const svg = await QRCode.toString(target.toString(), {
    type: "svg",
    errorCorrectionLevel: "H",
    margin: 2,
    width: 1200,
  });

  if (out) {
    await writeFile(out, svg, "utf8");
    console.log(`QR scritto in ${out}`);
  } else {
    console.log(await QRCode.toString(target.toString(), { type: "terminal", small: true }));
  }

  console.log(`\nPunta a: ${target.toString()}`);
}

void main();
