"use client";

import Link from "next/link";
import { useState } from "react";

import { publicConfig } from "@/lib/config.public";
import { holdDurationMs, rotationLoopMs } from "@/lib/display/timing";
import type { ModerationMode } from "@/lib/domain/types";
import { useAdminSnapshot } from "./useAdminSnapshot";

/**
 * Console di moderazione.
 *
 * Pensata per un telefono tenuto con una mano, al buio, mentre la band suona.
 * Due bersagli grandi, nessuna conferma sulle azioni normali (sono
 * reversibili). Tutto il resto — link e QR, revisione, impostazioni,
 * account — e' dietro un solo pulsante "Menu" (`/admin/menu`), apposta
 * fuori da qui: questa pagina deve restare quella su cui si sta per tutto
 * lo show, senza distrazioni.
 *
 * Ha anche un ruolo che non si vede: il polling di questa pagina E' il segnale
 * di presenza dell'operatore. Aprirla o chiuderla e' l'unico gesto necessario
 * per cambiare il comportamento del sistema — se nessuno guarda, i messaggi
 * puliti escono da soli invece di restare bloccati in coda.
 */

const MODE_TITLES: Record<ModerationMode, string> = {
  manual: "Manuale",
  assisted: "Assistita",
  auto: "Automatica",
};

/**
 * Durata leggibile al buio, con un'occhiata: "45 s", "2 min", "1 min 30 s".
 * Arrotondata, perche' e' una stima e non deve sembrare un cronometro.
 */
function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round((seconds % 60) / 10) * 10;
  if (rest === 0 || minutes >= 10) return `${minutes} min`;
  if (rest === 60) return `${minutes + 1} min`;
  return `${minutes} min ${rest} s`;
}

/**
 * Quante frasi stanno girando e ogni quanto torna la stessa.
 *
 * Niente soglie legate a un brano: il giro completo e' un tempo, e chi modera
 * lo confronta con il suo spettacolo (un brano di 4 minuti, un atto di 40).
 * L'unica soglia e' quella sotto cui le frasi si ripetono di continuo,
 * qualunque cosa stia succedendo sul palco.
 */
function RotationSummary({ count }: Readonly<{ count: number }>) {
  const low = count < publicConfig.moderation.lowRotationThreshold;
  const loop = rotationLoopMs(count);
  const hold = holdDurationMs(publicConfig.display.typicalMessageLength);

  let detail = "Nessuna frase a schermo: compariranno appena approvate.";
  if (count === 1) detail = "Resta ferma a schermo finché non ne arriva un'altra.";
  else if (count > 1) detail = `La stessa frase torna a schermo ogni ${formatDuration(loop)} circa.`;

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface-raised p-4">
      <span
        aria-hidden
        className={`h-5 w-5 shrink-0 rounded-full ${low ? "bg-red-500" : "bg-emerald-500"}`}
      />
      <div className="leading-tight">
        <p className="text-base font-semibold text-ink">
          <span className="font-mono tabular-nums">{count}</span>{" "}
          {count === 1 ? "frase in rotazione" : "frasi in rotazione"}
        </p>
        <p className="text-sm text-ink-dim">{detail}</p>
        <p className="mt-1 text-xs text-ink-faint">
          Ogni frase resta a schermo circa {formatDuration(hold)}, il tempo per leggerla con calma.
        </p>
      </div>
    </div>
  );
}

function StatDot({ value }: Readonly<{ value: number }>) {
  return (
    <span
      className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-surface-raised px-1.5 font-mono text-xs font-semibold tabular-nums text-ink-dim"
    >
      {value}
    </span>
  );
}

export function AdminConsole() {
  const { snapshot, setSnapshot, error, setError, call, confirmed, refresh } =
    useAdminSnapshot();
  /** Conferma non urgente (es. "10 frasi aggiunte."), separata dagli errori. */
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<Map<string, "approve" | "reject">>(new Map());
  const [addingSynthetic, setAddingSynthetic] = useState(false);
  /** Due tap: un tocco per sbaglio non deve chiudere o riaprire la serata. */
  const [armedEventToggle, setArmedEventToggle] = useState(false);

  async function moderate(id: string, action: "approve" | "reject") {
    // Niente rimozione ottimistica: il messaggio resta visibile, con un
    // loader al posto dei bottoni, finche' il server non conferma davvero.
    // Con tanti "Manda a schermo" premuti in fretta, un'uscita anticipata e'
    // proprio cio' che faceva ricomparire messaggi gia' approvati.
    setBusy((prev) => new Map(prev).set(id, action));

    try {
      await call("/api/admin/moderate", {
        method: "POST",
        body: JSON.stringify({ id, action }),
      });
      confirmed.current.add(id);
      setSnapshot((prev) =>
        prev ? { ...prev, pending: prev.pending.filter((m) => m.id !== id) } : prev,
      );
    } catch {
      setError("Azione non riuscita. Ricarico la coda.");
      void refresh();
    } finally {
      setBusy((prev) => {
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
    }
  }

  async function addSynthetic() {
    setAddingSynthetic(true);
    setError(null);
    setNotice(null);
    try {
      const result = (await call("/api/admin/control", {
        method: "POST",
        body: JSON.stringify({ action: "add-synthetic" }),
      })) as { added: number; available: number };
      setNotice(`${result.added} frasi aggiunte.`);
      // Aggiorna subito il residuo disponibile, senza aspettare il prossimo
      // poll: e' quello che disabilita il pulsante non appena si esaurisce.
      setSnapshot((prev) => (prev ? { ...prev, syntheticAvailable: result.available } : prev));
      void refresh();
    } catch {
      setError("Aggiunta non riuscita.");
    } finally {
      setAddingSynthetic(false);
    }
  }

  async function endEvent() {
    try {
      await call("/api/admin/control", {
        method: "POST",
        body: JSON.stringify({ action: "end-event" }),
      });
      void refresh();
    } catch {
      setError("Chiusura non riuscita. Riprova.");
    }
  }

  async function reopenEvent() {
    try {
      await call("/api/admin/control", {
        method: "POST",
        body: JSON.stringify({ action: "reopen-event" }),
      });
      void refresh();
    } catch {
      setError("Riapertura non riuscita. Riprova.");
    }
  }

  if (!snapshot) {
    return (
      <p className="py-20 text-center text-ink-dim">
        {error ?? "Carico la coda..."}
      </p>
    );
  }

  const lowRotation = snapshot.stats.rotating < publicConfig.moderation.lowRotationThreshold;
  const syntheticExhausted = snapshot.syntheticAvailable === 0;
  const syntheticNone = snapshot.syntheticTotal === 0;
  let syntheticButtonLabel = "+ Aggiungi 10 frasi pronte";
  if (addingSynthetic) syntheticButtonLabel = "Aggiungo...";
  else if (syntheticNone) syntheticButtonLabel = "Nessuna frase pronta: scrivile in Impostazioni";
  else if (syntheticExhausted) syntheticButtonLabel = "Frasi pronte esaurite";

  return (
    <>
      <div className="flex flex-col gap-6 pb-28">
        <header className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold">Moderazione</h1>
              <p className="truncate text-xs text-ink-faint">{snapshot.event.name}</p>
            </div>
            {/* L'unica uscita da questa pagina: tutto il resto (link, testi,
                revisione, account) sta nel menu, lontano da chi modera. */}
            <Link
              href="/admin/menu"
              className="shrink-0 rounded-full border border-line px-4 py-2 text-sm font-medium text-ink-dim transition active:bg-line"
            >
              Menu
            </Link>
          </div>

          <RotationSummary count={snapshot.stats.rotating} />

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-faint">
            {snapshot.event.moderationMode !== "auto" && (
              <span className="inline-flex items-center gap-1.5">
                <StatDot value={snapshot.stats.pending} />
                in coda
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <StatDot value={snapshot.stats.rejected} />
              bloccati
            </span>
          </div>

          <p className="text-xs text-ink-faint">
            Modalità: <span className="font-medium text-ink-dim">{MODE_TITLES[snapshot.event.moderationMode]}</span>
          </p>

          <div className="space-y-2">
            {lowRotation && (
              <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-300">
                {syntheticNone
                  ? "Poche frasi in rotazione. Puoi scrivere delle frasi pronte in Impostazioni, per riempire lo schermo quando il pubblico scrive poco."
                  : syntheticExhausted
                    ? "Poche frasi in rotazione, e le frasi pronte sono finite."
                    : "Poche frasi in rotazione: si ripetono di continuo. Aggiungi 10 frasi pronte."}
              </p>
            )}
            <button
              type="button"
              onClick={() => void addSynthetic()}
              disabled={addingSynthetic || syntheticExhausted}
              className="w-full rounded-xl border border-line py-3 text-sm font-medium text-ink-dim transition active:bg-line disabled:opacity-60"
            >
              {syntheticButtonLabel}
            </button>
          </div>
        </header>

        {error && (
          <p role="status" className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-300">
            {error}
          </p>
        )}

        {notice && (
          <p role="status" className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
            {notice}
          </p>
        )}

        {snapshot.pending.length === 0 ? (
          <p className="py-16 text-center text-ink-faint">Nessun messaggio in attesa.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {snapshot.pending.map((message) => {
              const pendingAction = busy.get(message.id);
              return (
                <li
                  key={message.id}
                  className={`overflow-hidden rounded-2xl border border-line bg-surface-raised transition-opacity ${
                    pendingAction ? "opacity-60" : ""
                  }`}
                >
                  <div className="space-y-2 p-4">
                    {message.filterVerdict === "suspect" && (
                      <span className="inline-block rounded-full bg-amber-500/15 px-2.5 py-1 text-[0.7rem] font-medium uppercase tracking-wide text-amber-400">
                        da verificare
                      </span>
                    )}
                    {message.source === "synthetic" && (
                      <span className="inline-block rounded-full bg-sky-500/15 px-2.5 py-1 text-[0.7rem] font-medium uppercase tracking-wide text-sky-400">
                        🤖 pre-scritta
                      </span>
                    )}
                    <p className="text-lg leading-snug text-ink">{message.body}</p>
                    {message.name && <p className="text-sm text-ink-dim">&mdash; {message.name}</p>}
                  </div>

                  {pendingAction ? (
                    <div className="flex items-center justify-center gap-2 border-t border-line bg-surface py-4 text-sm font-medium text-ink-dim">
                      <span
                        aria-hidden
                        className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                      />
                      {pendingAction === "approve" ? "Invio a schermo..." : "Blocco..."}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-px bg-line">
                      <button
                        type="button"
                        onClick={() => void moderate(message.id, "reject")}
                        className="bg-surface py-4 text-base font-semibold text-red-400 transition active:bg-red-500/15"
                      >
                        Blocca
                      </button>
                      <button
                        type="button"
                        onClick={() => void moderate(message.id, "approve")}
                        className="bg-surface py-4 text-base font-semibold text-emerald-400 transition active:bg-emerald-500/15"
                      >
                        Manda a schermo
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Fissa in fondo allo schermo, non in coda alla pagina: deve restare
          raggiungibile con un pollice anche a lista lunga, senza scorrere.
          Vive qui e non in /admin/settings perche' e' l'unica azione grave
          che serve esattamente nel momento in cui questa pagina e' aperta.
          Contestuale: chiudi/riapri non stanno mai insieme, e' sempre l'una
          o l'altra a seconda di come sta l'evento adesso. */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 px-4 pt-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto w-full max-w-lg">
          {snapshot.event.status === "ended" ? (
            <button
              type="button"
              onClick={() => {
                if (!armedEventToggle) {
                  setArmedEventToggle(true);
                  window.setTimeout(() => setArmedEventToggle(false), 4000);
                  return;
                }
                setArmedEventToggle(false);
                void reopenEvent();
              }}
              className={`w-full rounded-xl border py-3.5 text-sm font-semibold transition ${
                armedEventToggle
                  ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                  : "border-emerald-500/40 text-emerald-400 active:bg-emerald-500/15"
              }`}
            >
              {armedEventToggle ? "Tocca di nuovo per confermare" : "Rimetti i messaggi a schermo"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!armedEventToggle) {
                  setArmedEventToggle(true);
                  window.setTimeout(() => setArmedEventToggle(false), 4000);
                  return;
                }
                setArmedEventToggle(false);
                void endEvent();
              }}
              className={`w-full rounded-xl border py-3.5 text-sm font-semibold transition ${
                armedEventToggle
                  ? "border-accent bg-accent/20 text-accent"
                  : "border-accent/40 text-accent active:bg-accent/15"
              }`}
            >
              {armedEventToggle ? "Tocca di nuovo per confermare" : "Vai alla schermata finale"}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
