"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * Pezzi per mostrare i link di un evento: la riga copia/apri, i download e
 * l'anteprima del QR. Li usa la guida "Link e QR" (`EventGuide`).
 *
 * L'origine viene da `window.location`, come in `QrScreen`: identico in
 * locale, in rete locale e in produzione, senza configurare un dominio.
 */

function noSubscription(): () => void {
  return () => {};
}

/**
 * `null` nel render sul server, l'origine vera nel browser: senza mismatch
 * di idratazione e senza un render a vuoto in un effetto.
 */
export function useOrigin(): string | null {
  return useSyncExternalStore(noSubscription, () => window.location.origin, () => null);
}

export function LinkRow({ label, hint, url }: Readonly<{ label: string; hint: string; url: string }>) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard negata (http in rete locale, permessi): il link resta
      // comunque selezionabile a mano.
    }
  }

  return (
    <div className="space-y-1 rounded-xl border border-line bg-surface-raised p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-ink">{label}</p>
        <span className="flex shrink-0 gap-3 text-xs">
          <button type="button" onClick={() => void copy()} className="text-ink-dim underline underline-offset-2">
            {copied ? "Copiato" : "Copia"}
          </button>
          <a href={url} target="_blank" rel="noreferrer" className="text-ink-dim underline underline-offset-2">
            Apri
          </a>
        </span>
      </div>
      <p className="select-all break-all font-mono text-xs text-ink-faint">{url}</p>
      <p className="text-xs text-ink-faint">{hint}</p>
    </div>
  );
}

/**
 * Il QR da stampare. Generato qui, nel browser, con la stessa libreria e lo
 * stesso livello di correzione (H) di `/qr`: nessun servizio esterno.
 */
export function QrDownloads({ url, slug }: Readonly<{ url: string; slug: string }>) {
  const [busy, setBusy] = useState(false);

  async function download(kind: "svg" | "png") {
    setBusy(true);
    try {
      const QRCode = await import("qrcode");
      const options = { errorCorrectionLevel: "H" as const, margin: 2 };
      const href =
        kind === "svg"
          ? URL.createObjectURL(
              new Blob([await QRCode.toString(url, { ...options, type: "svg" })], {
                type: "image/svg+xml",
              }),
            )
          : await QRCode.toDataURL(url, { ...options, width: 2048 });

      const link = document.createElement("a");
      link.href = href;
      link.download = `qr-${slug}.${kind}`;
      link.click();
      if (kind === "svg") window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => void download("svg")}
        className="rounded-xl border border-line py-3 text-sm font-medium text-ink-dim transition active:bg-line disabled:opacity-60"
      >
        Scarica SVG (stampa)
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void download("png")}
        className="rounded-xl border border-line py-3 text-sm font-medium text-ink-dim transition active:bg-line disabled:opacity-60"
      >
        Scarica PNG
      </button>
    </div>
  );
}

/** Anteprima del QR, generata nel browser come i download. */
export function QrPreview({
  url,
  className = "mx-auto w-48",
}: Readonly<{ url: string; className?: string }>) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void import("qrcode")
      .then((QRCode) => QRCode.toDataURL(url, { errorCorrectionLevel: "H", margin: 2, width: 480 }))
      .then((data) => {
        if (!cancelled) setSrc(data);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <div className={`aspect-square overflow-hidden rounded-2xl bg-white ${className}`}>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- data URL generato qui, niente da ottimizzare
        <img src={src} alt="QR della pagina del pubblico" className="size-full" />
      )}
    </div>
  );
}

/** Il QR vero dell'evento, a partire dal solo slug: l'origine la sa il browser. */
export function EventQr({ slug, className }: Readonly<{ slug: string; className?: string }>) {
  const origin = useOrigin();
  if (!origin) return <div className={`aspect-square rounded-2xl bg-white/10 ${className ?? ""}`} />;
  return <QrPreview url={`${origin}/e/${slug}`} className={className} />;
}
