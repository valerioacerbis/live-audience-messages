"use client";

import Link from "next/link";

import { LinkRow, QrDownloads, QrPreview, useOrigin } from "./EventLinks";

/**
 * Le istruzioni per l'uso dell'evento: cosa sono i link, dove va ciascuno.
 *
 * Si vede subito dopo aver creato l'evento, ed e' sempre raggiungibile da
 * "Link e QR" in moderazione. Il punto non e' elencare URL, e' dire a chi
 * gestisce la serata quale schermo apre cosa: il QR va al pubblico, il
 * display al proiettore, la moderazione al proprio telefono.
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
    <div className="flex flex-col gap-8 pb-10">
      <header className="space-y-2 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.25em] text-accent">{eventName}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-balance">
          {firstTime ? "Il tuo evento è pronto" : "Link e QR del tuo evento"}
        </h1>
        <p className="text-balance text-sm text-ink-dim">
          Tre cose da aprire su tre schermi diversi. Questa pagina la ritrovi sempre nel
          Menu della moderazione, alla voce «Link e QR».
        </p>
      </header>

      <Step number={1} title="Il QR per il pubblico" where="Da stampare o proiettare in sala">
        <QrPreview url={publicUrl} />
        <QrDownloads url={publicUrl} slug={slug} />
        <LinkRow
          label="Pagina del pubblico"
          hint="È l'indirizzo dentro il QR: si può anche condividere sui social o via messaggio."
          url={publicUrl}
        />
      </Step>

      <Step number={2} title="Il maxischermo" where="Sul computer collegato al proiettore">
        <LinkRow
          label="Display: i messaggi in onda"
          hint="Aprilo, premi «Entra in scena» e lascialo a schermo intero per tutto lo spettacolo."
          url={displayUrl}
        />
        <LinkRow
          label="QR a tutto schermo (facoltativo)"
          hint="Da proiettare prima che inizi, per invitare a scrivere. Quando parte lo spettacolo passa al display."
          url={qrUrl}
        />
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-300">
          Questi due link sono privati: chi li ha può vedere il tuo display. Non metterli nel QR e
          non condividerli col pubblico.
        </p>
      </Step>

      <Step number={3} title="La moderazione" where="Sul tuo telefono, durante lo spettacolo">
        <LinkRow
          label="Moderazione"
          hint="Accedi con il tuo nome utente e la tua password. Da qui approvi o blocchi i messaggi prima che vadano a schermo."
          url={adminUrl}
        />
      </Step>

      <Step number={4} title="I tuoi testi" where="Quando vuoi, anche adesso">
        <p className="text-sm text-ink-dim">
          Titolo, descrizione, pagina di conferma, frase finale, frasi pronte: i testi che vede il
          pubblico partono da quelli predefiniti e si cambiano in Impostazioni.
        </p>
        <Link
          href="/admin/settings"
          className="block rounded-xl border border-line py-3 text-center text-sm font-medium text-ink-dim transition active:bg-line"
        >
          Personalizza i testi
        </Link>
      </Step>

      <Link
        href="/admin"
        className="block w-full rounded-2xl bg-accent px-6 py-4 text-center text-lg font-semibold text-black transition active:scale-98"
      >
        {firstTime ? "Ho capito, vai alla moderazione" : "Torna alla moderazione"}
      </Link>
      {!firstTime && (
        <Link href="/admin/menu" className="-mt-4 text-center text-xs text-ink-faint underline underline-offset-2">
          &larr; Menu
        </Link>
      )}
    </div>
  );
}

function Step({
  number,
  title,
  where,
  children,
}: Readonly<{ number: number; title: string; where: string; children: React.ReactNode }>) {
  return (
    <section className="space-y-3">
      <div className="flex items-start gap-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent/15 font-mono text-sm font-semibold text-accent">
          {number}
        </span>
        <div>
          <h2 className="font-semibold text-ink">{title}</h2>
          <p className="text-xs text-ink-faint">{where}</p>
        </div>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}
