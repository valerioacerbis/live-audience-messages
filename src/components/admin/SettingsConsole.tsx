"use client";

import Link from "next/link";
import { useState } from "react";

import type { EventCopy } from "@/lib/domain/eventCopy";
import type { ModerationMode } from "@/lib/domain/types";
import { TextsForm } from "./TextsForm";
import { useAdminSnapshot } from "./useAdminSnapshot";

/**
 * Impostazioni, in tre schede: i testi che vede il pubblico, come funziona
 * la moderazione, e le azioni d'emergenza. Separate dalla console
 * principale apposta: non devono distrarre chi sta approvando messaggi per
 * due ore di fila.
 *
 * Le schede nascoste restano montate: passare da "Testi" a "Moderazione" e
 * tornare non deve far perdere quello che si stava scrivendo.
 *
 * Testi e frase finale arrivano dalla pagina (Server Component), non dal
 * polling: cambiano solo quando li cambia chi e' qui, e il form non deve
 * vedersi riscrivere i campi da un poll mentre si digita. Il polling resta
 * per la modalita' e, soprattutto, come segnale di presenza dell'operatore.
 */

type Tab = "texts" | "moderation" | "emergency";

const TABS: { id: Tab; label: string }[] = [
  { id: "texts", label: "Testi" },
  { id: "moderation", label: "Moderazione" },
  { id: "emergency", label: "Emergenza" },
];

const MODE_LABELS: Record<ModerationMode, { title: string; hint: string }> = {
  manual: {
    title: "Manuale",
    hint: "Approvi sempre tu, messaggio per messaggio. Se chiudi la moderazione (o perdi la connessione), la coda si ferma e aspetta il tuo ritorno.",
  },
  assisted: {
    title: "Assistita",
    hint: "Consigliata. I messaggi puliti aspettano un attimo un tuo tap: se non arriva, passano da soli. Quelli dubbi restano in coda ad aspettarti.",
  },
  auto: {
    title: "Automatica",
    hint: "Decide il filtro, che tu ci sia o no. Quelli dubbi restano comunque in coda ad aspettarti.",
  },
};

export function SettingsConsole({
  name,
  copy,
  closingPhrase,
}: Readonly<{
  name: string;
  copy: EventCopy;
  closingPhrase: string;
}>) {
  const [tab, setTab] = useState<Tab>("texts");

  return (
    <div className="flex flex-col gap-5">
      <header className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h1 className="text-xl font-semibold">Impostazioni</h1>
          <Link href="/admin/menu" className="text-xs text-ink-faint underline underline-offset-2">
            &larr; Menu
          </Link>
        </div>

        <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-surface-raised p-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`rounded-lg py-2.5 text-sm font-medium transition ${
                tab === item.id ? "bg-ink text-black" : "text-ink-dim active:bg-line"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <div role="tabpanel" hidden={tab !== "texts"} className="space-y-4">
        <Intro>
          Tutto quello che il pubblico legge, schermata per schermata. Ogni riquadro mostra
          un&apos;anteprima che cambia mentre scrivi.
        </Intro>
        <TextsForm initialName={name} initialCopy={copy} initialClosingPhrase={closingPhrase} />
      </div>

      <LiveSettings tab={tab} />
    </div>
  );
}

function Intro({ children }: Readonly<{ children: React.ReactNode }>) {
  return <p className="px-1 text-sm leading-relaxed text-ink-dim">{children}</p>;
}

/** Le due schede che leggono e cambiano lo stato vivo dell'evento. */
function LiveSettings({ tab }: Readonly<{ tab: Tab }>) {
  const { snapshot, error, call, refresh } = useAdminSnapshot();
  /** Svuota e Elimina chiedono due tap: un tocco per sbaglio non e' recuperabile. */
  const [armedPanic, setArmedPanic] = useState(false);
  const [armedPurge, setArmedPurge] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function control(body: Record<string, unknown>, confirmation?: string) {
    try {
      await call("/api/admin/control", { method: "POST", body: JSON.stringify(body) });
      if (confirmation) setDone(confirmation);
      void refresh();
    } catch {
      // L'errore di connessione e' gia' mostrato da useAdminSnapshot al
      // prossimo poll: qui basta non far sparire l'armatura in silenzio.
    }
  }

  function armOrRun(armed: boolean, arm: (value: boolean) => void, run: () => void) {
    if (!armed) {
      arm(true);
      setDone(null);
      window.setTimeout(() => arm(false), 4000);
      return;
    }
    arm(false);
    run();
  }

  const loading = (
    <p className="py-10 text-center text-sm text-ink-dim">{error ?? "Carico..."}</p>
  );

  return (
    <>
      <div role="tabpanel" hidden={tab !== "moderation"} className="space-y-4">
        <Intro>
          Cosa succede a un messaggio quando arriva: chi decide se va a schermo, e cosa succede se
          non ci sei.
        </Intro>
        {snapshot ? (
          <div className="space-y-2">
            {(Object.keys(MODE_LABELS) as ModerationMode[]).map((option) => {
              const selected = snapshot.event.moderationMode === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => void control({ action: "set-mode", mode: option })}
                  aria-pressed={selected}
                  className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition ${
                    selected ? "border-accent bg-accent/10" : "border-line bg-surface-raised active:bg-line"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${
                      selected ? "border-accent" : "border-line"
                    }`}
                  >
                    {selected && <span className="size-2.5 rounded-full bg-accent" />}
                  </span>
                  <span className="space-y-1">
                    <span className="block font-semibold text-ink">{MODE_LABELS[option].title}</span>
                    <span className="block text-sm leading-relaxed text-ink-dim">
                      {MODE_LABELS[option].hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          loading
        )}
      </div>

      <div role="tabpanel" hidden={tab !== "emergency"} className="space-y-4">
        <Intro>Azioni che non si possono annullare. Ognuna chiede un secondo tocco di conferma.</Intro>
        {done && (
          <output className="block rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
            {done}
          </output>
        )}
        {snapshot ? (
          <>
            <section className="space-y-3 rounded-2xl border border-red-500/30 bg-surface-raised p-4">
              <div className="space-y-1">
                <h3 className="font-semibold text-ink">Svuota lo schermo</h3>
                <p className="text-sm leading-relaxed text-ink-dim">
                  Se a schermo è finito qualcosa che non doveva. Toglie subito tutto dal
                  maxischermo, e i messaggi già passati non tornano più in rotazione. Quelli che
                  arrivano dopo si vedono normalmente.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  armOrRun(armedPanic, setArmedPanic, () =>
                    void control({ action: "clear" }, "Schermo svuotato."),
                  )
                }
                className={`w-full rounded-xl border py-3.5 text-sm font-semibold transition ${
                  armedPanic
                    ? "border-red-500 bg-red-500/20 text-red-200"
                    : "border-red-500/40 text-red-400 active:bg-red-500/15"
                }`}
              >
                {armedPanic ? "Tocca di nuovo per confermare" : "Svuota lo schermo adesso"}
              </button>
            </section>

            <section className="space-y-3 rounded-2xl border border-line bg-surface-raised p-4">
              <div className="space-y-1">
                <h3 className="font-semibold text-ink">Elimina tutti i messaggi</h3>
                <p className="text-sm leading-relaxed text-ink-dim">
                  Per ripartire da zero, per esempio dopo le prove del pomeriggio. Cancella per
                  sempre tutti i messaggi dell&apos;evento, e se avevi mandato la schermata finale
                  torna alla rotazione. I testi e le frasi pronte restano.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  armOrRun(armedPurge, setArmedPurge, () =>
                    void control({ action: "purge" }, "Messaggi eliminati."),
                  )
                }
                className={`w-full rounded-xl border py-3 text-sm font-medium transition ${
                  armedPurge
                    ? "border-red-500 bg-red-500/20 text-red-200"
                    : "border-line text-ink-dim active:bg-line"
                }`}
              >
                {armedPurge
                  ? "Tocca di nuovo: elimina per sempre"
                  : `Elimina tutti i messaggi (${snapshot.stats.total})`}
              </button>
            </section>
          </>
        ) : (
          loading
        )}
      </div>
    </>
  );
}
