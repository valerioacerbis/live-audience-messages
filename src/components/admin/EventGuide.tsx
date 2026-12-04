"use client";

import Link from "next/link";
import { Help, LinkActions, QrDownloads, QrPreview, useOrigin } from "./EventLinks";

/**
 * Le istruzioni per l'uso dell'evento: tre schermi, tre link.
 *
 * Si vede subito dopo aver creato l'evento, ed e' sempre raggiungibile da
 * "Link e QR" in moderazione. A colpo d'occhio deve dire solo quale schermo
 * apre cosa: il QR va al pubblico, il display al proiettore, la moderazione
 * al proprio telefono. Le spiegazioni stanno nel "?" di ogni passo.
 */
export function EventGuide({
  slug,
  displayKey,
  eventName,
  firstTime,
}: Readonly<{ slug: string; displayKey: string; eventName: string; firstTime: boolean }>) {
  const origin = useOrigin();
  if (!origin) return null;

  const publicUrl = `${origin}/e/${slug}`;
  const qrUrl = `${origin}/qr/${displayKey}`;
  const displayUrl = `${origin}/display/${displayKey}`;
  const adminUrl = `${origin}/admin`;

  return (
    <div className="flex flex-col gap-4 pb-10">
      <header className="mb-2 space-y-1 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.25em] text-accent">{eventName}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          {firstTime ? "Il tuo evento è pronto" : "Link e QR"}
        </h1>
        <p className="text-sm text-ink-dim">Tre schermi, tre link.</p>
      </header>

      <Step
        number={1}
        title="QR per il pubblico"
        where="Da stampare o proiettare in sala"
        help="Il pubblico inquadra il QR e arriva alla pagina da cui scrive i messaggi. Scarica l'SVG per la stampa, il PNG per i social. Il link si può condividere liberamente."
      >
        <QrPreview url={publicUrl} className="mx-auto w-36" />
        <QrDownloads url={publicUrl} slug={slug} />
        <LinkActions url={publicUrl} />
      </Step>

      <Step
        number={2}
        title="Maxischermo"
        where="Sul computer collegato al proiettore"
        help="Apri il display, premi «Entra in scena» e lascialo a schermo intero per tutta la serata. Prima dell'inizio puoi proiettare il QR a tutto schermo. Questi link sono privati: non condividerli con il pubblico."
      >
        <LinkActions url={displayUrl} primary="Apri il display" />
        <LinkActions url={qrUrl} primary="QR a tutto schermo" subtle />
      </Step>

      <Step
        number={3}
        title="Moderazione"
        where="Sul tuo telefono, durante la serata"
        help="Entra con il tuo nome utente e la tua password. Da qui approvi o blocchi i messaggi prima che arrivino sul maxischermo."
      >
        <LinkActions url={adminUrl} primary="Apri la moderazione" />
      </Step>

      <Link
        href="/admin"
        className="mt-4 block w-full rounded-2xl bg-accent px-6 py-4 text-center text-lg font-semibold text-black transition active:scale-98"
      >
        {firstTime ? "Fatto, vai alla moderazione" : "Torna alla moderazione"}
      </Link>
      <div className="flex justify-center gap-6 text-xs text-ink-faint">
        {!firstTime && (
          <Link href="/admin/menu" className="underline underline-offset-2">
            &larr; Menu
          </Link>
        )}
        <Link href="/admin/settings" className="underline underline-offset-2">
          Personalizza i testi
        </Link>
      </div>
    </div>
  );
}

function Step({
  number,
  title,
  where,
  help,
  children,
}: Readonly<{ number: number; title: string; where: string; help: string; children: React.ReactNode }>) {
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface-raised p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent font-mono text-sm font-bold text-black">
          {number}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-ink">{title}</h2>
          <p className="text-xs text-ink-faint">{where}</p>
        </div>
        <Help text={help} />
      </div>
      <div className="space-y-2">{children}</div>
    </section>
  );
}
