import Link from "next/link";

import { EventQr } from "@/components/admin/EventLinks";
import { OperatorHeartbeat } from "@/components/admin/OperatorHeartbeat";
import { isAdmin, listAccounts } from "@/lib/service/accounts";
import { getEventStats } from "@/lib/service/admin";
import { requireAccountWithEvent } from "../authGate";

/**
 * Tutto quello che non serve mentre si modera, in un posto solo. La
 * moderazione ha un unico pulsante "Menu" che porta qui.
 *
 * Ogni voce si spiega da sola, come i riquadri delle Impostazioni: un'anteprima
 * di cosa c'e' dentro (con i dati veri dell'evento dove costa poco: il QR, i
 * conteggi), cosa ci si trova e quando serve. Chi apre il menu per la prima
 * volta non deve indovinare cosa sia "Revisione".
 *
 * Link semplici e form HTML: funziona anche se il JavaScript non parte. Il
 * segnale di presenza invece si', ed e' voluto: chi e' qui sta ancora
 * presidiando la serata.
 */
export default async function AdminMenuPage() {
  const { user, event } = await requireAccountWithEvent();
  const admin = isAdmin(user);
  const [stats, accounts] = await Promise.all([
    getEventStats(event),
    admin ? listAccounts(user) : Promise.resolve(null),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 py-6 pb-10">
      <OperatorHeartbeat />

      <header className="space-y-1">
        <h1 className="text-xl font-semibold">Menu</h1>
        <p className="text-sm text-ink-dim">
          Tutto quello che non serve mentre moderi. Tocca un riquadro per aprirlo.
        </p>
      </header>

      <Link
        href="/admin"
        className="block w-full rounded-2xl bg-accent px-6 py-4 text-center text-lg font-semibold text-black transition active:scale-98"
      >
        Torna alla moderazione
      </Link>

      <MenuCard
        href="/admin/start"
        title="Link e QR"
        what="Il QR da stampare e i tre indirizzi del tuo evento: quello per il pubblico, quello del display da aprire sul computer del proiettore, quello della moderazione."
        when="Prima dello spettacolo: per stampare il QR e preparare il maxischermo."
        preview={
          <div className="flex items-center gap-4">
            <EventQr slug={event.slug} className="w-20 shrink-0 rounded-lg" />
            <ul className="flex-1 space-y-1.5 text-[0.7rem]">
              <PreviewLink who="Pubblico" where="lo apre dal QR" />
              <PreviewLink who="Display" where="sul proiettore" />
              <PreviewLink who="Moderazione" where="sul tuo telefono" />
            </ul>
          </div>
        }
      />

      <MenuCard
        href="/admin/review"
        title="Revisione"
        what="I messaggi già decisi, in due elenchi: quelli andati a schermo e quelli bloccati. Da qui rimuovi dallo schermo un messaggio approvato per errore, o ne mandi a schermo uno bloccato per sbaglio."
        when="Quando ti accorgi di aver sbagliato una decisione in moderazione."
        preview={
          <div className="grid grid-cols-2 gap-2 text-[0.7rem]">
            <PreviewList
              title="A schermo"
              count={stats.approved}
              example="Che serata pazzesca!"
              action="Rimuovi"
              tone="red"
            />
            <PreviewList
              title="Bloccati"
              count={stats.rejected}
              example="Grazie a tutti 🙏"
              action="Manda a schermo"
              tone="green"
            />
          </div>
        }
      />

      <MenuCard
        href="/admin/settings"
        title="Impostazioni"
        what="Tre schede. Testi: tutto quello che legge il pubblico, con l'anteprima. Moderazione: chi decide cosa va a schermo. Emergenza: svuotare lo schermo o cancellare i messaggi."
        when="Prima dell'evento per i testi; durante, se serve un'emergenza."
        preview={
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1 text-center text-[0.65rem]">
              <span className="rounded-md bg-ink py-1 font-medium text-black">Testi</span>
              <span className="py-1 text-ink-dim">Moderazione</span>
              <span className="py-1 text-ink-dim">Emergenza</span>
            </div>
            <div className="mx-auto w-28 rounded-xl border-2 border-line bg-stage p-2 text-center">
              <p className="text-[0.45rem] uppercase tracking-[0.2em] text-accent">{event.name}</p>
              <p className="text-[0.6rem] font-semibold text-ink">Il tuo titolo</p>
              <div className="mt-1 h-3 rounded border border-line" />
              <div className="mt-1 h-2.5 rounded bg-accent" />
            </div>
          </div>
        }
      />

      {accounts && (
        <MenuCard
          href="/admin/accounts"
          title="Account"
          badge="solo admin"
          what="Gli inviti per far entrare nuovi organizzatori, l'elenco di tutti gli account con il loro evento, il reset della password e la sospensione."
          when="Quando vuoi invitare qualcuno o qualcuno ha dimenticato la password."
          preview={
            <div className="space-y-1.5 text-[0.7rem]">
              <div className="rounded-lg bg-accent py-1.5 text-center font-semibold text-black">
                Genera invito
              </div>
              {accounts.slice(0, 2).map((account) => (
                <div
                  key={account.id}
                  className="flex items-center justify-between rounded-lg border border-line px-2 py-1"
                >
                  <span className="truncate text-ink">{account.username}</span>
                  <span className="font-mono text-[0.6rem] text-ink-faint">{account.role}</span>
                </div>
              ))}
              {accounts.length > 2 && (
                <p className="text-center text-[0.6rem] text-ink-faint">
                  e altri {accounts.length - 2}
                </p>
              )}
            </div>
          }
        />
      )}

      <section className="flex items-center justify-between gap-3 border-t border-line px-1 pt-4">
        <p className="text-xs text-ink-faint">
          Accesso come <span className="font-medium text-ink-dim">{user.username}</span>
          <span className="font-mono"> · {user.role}</span>
        </p>
        <form method="POST" action="/api/admin/logout">
          <button type="submit" className="text-xs text-ink-dim underline underline-offset-2">
            Esci
          </button>
        </form>
      </section>
    </main>
  );
}

function MenuCard({
  href,
  title,
  badge,
  what,
  when,
  preview,
}: Readonly<{
  href: string;
  title: string;
  badge?: string;
  what: string;
  when: string;
  preview: React.ReactNode;
}>) {
  return (
    <Link
      href={href}
      className="block space-y-3 rounded-2xl border border-line bg-surface-raised p-4 transition active:bg-line"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-ink">
          {title}
          {badge && (
            <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 align-middle font-mono text-[0.6rem] font-medium text-accent">
              {badge}
            </span>
          )}
        </h2>
        <span aria-hidden className="text-xl text-ink-faint">
          ›
        </span>
      </div>

      <div className="rounded-xl border border-line bg-stage p-3">{preview}</div>

      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-[0.65rem] font-medium uppercase tracking-wide text-ink-faint">Cosa trovi</dt>
          <dd className="leading-relaxed text-ink-dim">{what}</dd>
        </div>
        <div>
          <dt className="text-[0.65rem] font-medium uppercase tracking-wide text-ink-faint">Quando ti serve</dt>
          <dd className="leading-relaxed text-ink-dim">{when}</dd>
        </div>
      </dl>
    </Link>
  );
}

function PreviewLink({ who, where }: Readonly<{ who: string; where: string }>) {
  return (
    <li className="flex items-baseline justify-between gap-2 rounded-md border border-line px-2 py-1">
      <span className="font-medium text-ink">{who}</span>
      <span className="text-ink-faint">{where}</span>
    </li>
  );
}

function PreviewList({
  title,
  count,
  example,
  action,
  tone,
}: Readonly<{ title: string; count: number; example: string; action: string; tone: "red" | "green" }>) {
  return (
    <div className="space-y-1.5">
      <p className="text-ink-dim">
        {title} <span className="font-mono text-ink-faint">({count})</span>
      </p>
      <div className="space-y-1 rounded-lg border border-dashed border-line p-2">
        <p className="text-[0.55rem] uppercase tracking-wide text-ink-faint">esempio</p>
        <p className="text-ink">{example}</p>
        <p className={`text-right text-[0.6rem] font-semibold ${tone === "red" ? "text-red-400" : "text-emerald-400"}`}>
          {action}
        </p>
      </div>
    </div>
  );
}
