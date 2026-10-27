"use client";

import { useState } from "react";

import { publicConfig } from "@/lib/config.public";
import { EVENT_NAME_MAX_LENGTH } from "@/lib/domain/account";
import {
  COPY_FIELDS,
  FILLER_PHRASES_MAX,
  formatFillerPhrases,
  parseFillerPhrases,
  type CopyKey,
  type CopySection,
  type EventCopy,
} from "@/lib/domain/eventCopy";
import { countGraphemes } from "@/lib/domain/sanitize";

/**
 * Tutti i testi pubblici dell'evento, divisi per schermata.
 *
 * Ogni riquadro dice dove si vede il testo e ne mostra un'anteprima che
 * segue quello che si scrive: chi gestisce l'evento non deve indovinare a
 * cosa serve "Testo sotto il titolo", lo vede. Un solo salvataggio per
 * tutto, con una barra che compare in basso appena c'e' qualcosa da salvare.
 *
 * I campi partono dai testi che il pubblico vede adesso, default compresi.
 * Un campo obbligatorio svuotato torna al testo predefinito; uno facoltativo
 * svuotato sparisce. I limiti veri li applica il server: un suo rifiuto
 * arriva qui come messaggio leggibile, senza cancellare quello che si e'
 * scritto.
 */

type Copy = Record<CopyKey, string>;

const fieldsOf = (section: CopySection) => COPY_FIELDS.filter((f) => f.section === section);

export function TextsForm({
  initialName,
  initialCopy,
  initialClosingPhrase,
}: Readonly<{ initialName: string; initialCopy: EventCopy; initialClosingPhrase: string }>) {
  const [name, setName] = useState(initialName);
  const [copy, setCopy] = useState<Copy>(() => {
    const values = {} as Copy;
    for (const field of COPY_FIELDS) values[field.key] = initialCopy[field.key];
    return values;
  });
  const [closing, setClosing] = useState(initialClosingPhrase);
  const [filler, setFiller] = useState(() => formatFillerPhrases(initialCopy.fillerPhrases));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const { messageMaxLength, closingPhraseMaxLength } = publicConfig.limits;
  const defaultClosing = publicConfig.event.closingPhrase;
  const phrases = parseFillerPhrases(filler);
  const longPhrase = phrases.findIndex((p) => countGraphemes(p.body) > messageMaxLength);
  const tooMany = phrases.length > FILLER_PHRASES_MAX;
  const nameLength = countGraphemes(name.trim());
  const blocked =
    nameLength === 0 ||
    nameLength > EVENT_NAME_MAX_LENGTH ||
    COPY_FIELDS.some((f) => countGraphemes(copy[f.key]) > f.max) ||
    countGraphemes(closing) > closingPhraseMaxLength ||
    longPhrase >= 0 ||
    tooMany;

  /** Quello che vedra' il pubblico: i campi obbligatori vuoti tornano al default. */
  const shown = (key: CopyKey) => {
    const field = COPY_FIELDS.find((f) => f.key === key)!;
    const value = copy[key].trim();
    return value.length === 0 && !field.optional ? field.default : value;
  };
  const shownClosing = closing.trim() || defaultClosing;

  let fillerStatus = `${phrases.length} ${phrases.length === 1 ? "frase" : "frasi"}, al massimo ${messageMaxLength} caratteri ciascuna`;
  if (tooMany) fillerStatus = `Al massimo ${FILLER_PHRASES_MAX} frasi.`;
  if (longPhrase >= 0) fillerStatus = `La riga ${longPhrase + 1} supera ${messageMaxLength} caratteri.`;

  let statusColor = "text-ink-dim";
  if (result) statusColor = result.ok ? "text-emerald-300" : "text-red-300";

  function edit(update: () => void) {
    update();
    setDirty(true);
    setResult(null);
  }

  const setField = (key: CopyKey) => (value: string) =>
    edit(() => setCopy((prev) => ({ ...prev, [key]: value })));

  async function save() {
    setSaving(true);
    setResult(null);
    try {
      const response = await fetch("/api/admin/control", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          action: "set-texts",
          name,
          copy,
          fillerPhrases: phrases,
          closingPhrase: closing,
        }),
      });
      if (response.status === 401) {
        window.location.replace("/admin/login");
        return;
      }
      const data = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) {
        setResult({ ok: false, message: data.message ?? "Salvataggio non riuscito. Riprova." });
        return;
      }
      // I campi obbligatori svuotati sono tornati al default: lo si mostra,
      // cosi' il form resta lo specchio di cio' che vede il pubblico.
      setCopy((prev) => {
        const next = { ...prev };
        for (const field of COPY_FIELDS) {
          if (!field.optional && prev[field.key].trim().length === 0) next[field.key] = field.default;
        }
        return next;
      });
      if (closing.trim().length === 0) setClosing(defaultClosing);
      setDirty(false);
      setResult({ ok: true, message: "Salvato. Il pubblico vede i testi nuovi da subito." });
    } catch {
      // Quello che si e' scritto resta nei campi: basta riprovare.
      setResult({ ok: false, message: "Connessione persa. Riprova." });
    } finally {
      setSaving(false);
    }
  }

  const fieldProps = (key: CopyKey) => {
    const field = COPY_FIELDS.find((f) => f.key === key)!;
    return {
      id: `copy-${key}`,
      label: field.label,
      hint: field.optional ? "Facoltativo: se lo svuoti, sparisce." : `Se lo svuoti torna a «${field.default}».`,
      value: copy[key],
      max: field.max,
      multiline: field.multiline,
      onChange: setField(key),
    };
  };

  return (
    <div className="space-y-5 pb-24">
      <Card
        title="Nome dell'evento"
        where="In piccolo sopra il titolo, sul telefono e sul maxischermo. Lo vedi anche in cima alla moderazione."
      >
        <Field
          id="event-name"
          label="Nome"
          hint="Obbligatorio."
          value={name}
          max={EVENT_NAME_MAX_LENGTH}
          onChange={(value) => edit(() => setName(value))}
        />
      </Card>

      <Card
        number={1}
        title="Pagina del pubblico"
        where="Sul telefono, appena il pubblico inquadra il QR."
        preview={
          <PhonePreview>
            <p className="text-[0.55rem] font-medium uppercase tracking-[0.2em] text-accent">{name}</p>
            <p className="text-base font-semibold leading-tight text-ink">{shown("title")}</p>
            {shown("description") && (
              <p className="whitespace-pre-line text-[0.65rem] text-ink-dim">{shown("description")}</p>
            )}
            <div className="mt-1 rounded-lg border border-line bg-surface-raised px-2 py-3 text-left text-[0.65rem] text-ink-faint">
              {shown("messagePlaceholder")}
            </div>
            <div className="rounded-lg border border-line bg-surface-raised px-2 py-1.5 text-left text-[0.65rem] text-ink-faint">
              {shown("namePlaceholder")}
            </div>
            <div className="rounded-lg bg-accent py-1.5 text-[0.7rem] font-semibold text-black">
              {shown("submitLabel")}
            </div>
            {shown("footnote") && <p className="text-[0.55rem] text-ink-faint">{shown("footnote")}</p>}
          </PhonePreview>
        }
      >
        {fieldsOf("public").map((field) => (
          <Field key={field.key} {...fieldProps(field.key)} />
        ))}
      </Card>

      <Card
        number={2}
        title="Conferma dopo l'invio"
        where="Sul telefono, subito dopo che il pubblico ha premuto il pulsante di invio."
        preview={
          <PhonePreview>
            <div className="mx-auto grid size-8 place-items-center rounded-full bg-accent text-xs text-black">✓</div>
            {shown("thanksEyebrow") && (
              <p className="text-[0.55rem] font-medium uppercase tracking-[0.2em] text-accent">
                {shown("thanksEyebrow")}
              </p>
            )}
            <p className="text-base font-semibold leading-tight text-ink">{shown("thanksTitle")}</p>
            {shown("thanksBody") && (
              <p className="whitespace-pre-line text-[0.65rem] text-ink-dim">{shown("thanksBody")}</p>
            )}
            <div className="rounded-full border border-line py-1.5 text-[0.65rem] text-ink">
              {shown("writeAnotherLabel")}
            </div>
          </PhonePreview>
        }
      >
        {fieldsOf("thanks").map((field) => (
          <Field key={field.key} {...fieldProps(field.key)} />
        ))}
      </Card>

      <Card
        number={3}
        title="Schermata del QR"
        where="Sul maxischermo prima dello spettacolo, se proietti il link «QR a tutto schermo»."
        preview={
          <ScreenPreview>
            <p className="text-[0.5rem] font-medium uppercase tracking-[0.25em] text-accent">{name}</p>
            <p className="text-sm font-semibold leading-tight text-ink">{shown("qrTitle")}</p>
            {shown("qrSubtitle") && <p className="text-[0.6rem] text-ink-dim">{shown("qrSubtitle")}</p>}
            <div className="mx-auto mt-1 size-10 rounded bg-white" aria-hidden />
          </ScreenPreview>
        }
      >
        {fieldsOf("qr").map((field) => (
          <Field key={field.key} {...fieldProps(field.key)} />
        ))}
      </Card>

      <Card
        number={4}
        title="Frase finale"
        where="Sul maxischermo, quando in moderazione premi «Vai alla schermata finale»."
        preview={
          <ScreenPreview>
            <p className="text-base font-semibold leading-tight text-ink">{shownClosing}</p>
          </ScreenPreview>
        }
      >
        <Field
          id="closing-phrase"
          label="Frase"
          hint={`Se la svuoti torna a «${defaultClosing}».`}
          value={closing}
          max={closingPhraseMaxLength}
          onChange={(value) => edit(() => setClosing(value))}
        />
      </Card>

      <Card
        number={5}
        title="Frasi pronte"
        where="Sul maxischermo, quando il pubblico scrive poco: le aggiungi tu dalla moderazione con «Aggiungi 10 frasi pronte». Girano anche nella modalità demo."
      >
        <div className="space-y-1.5">
          <p className="px-1 text-xs leading-relaxed text-ink-faint">
            Una per riga. Il nome, facoltativo, va dopo una barra verticale:{" "}
            <span className="font-mono text-ink-dim">Che serata | Marco</span>
          </p>
          <textarea
            id="filler-phrases"
            aria-label="Frasi pronte, una per riga"
            value={filler}
            onChange={(e) => edit(() => setFiller(e.target.value))}
            rows={8}
            placeholder={"Grazie per questa serata | Anna\nNon dimenticherò mai questo concerto"}
            className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 font-mono text-xs leading-relaxed text-ink placeholder:text-ink-faint"
          />
          <p className={`px-1 text-xs ${longPhrase >= 0 || tooMany ? "text-red-400" : "text-ink-faint"}`}>
            {fillerStatus}
          </p>
        </div>
      </Card>

      {/* Fissa in basso, solo quando serve: con sei riquadri da scorrere un
          pulsante in fondo alla pagina si dimentica. */}
      {(dirty || result) && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 px-4 pt-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex w-full max-w-lg items-center gap-3">
            <output className={`flex-1 text-xs ${statusColor}`}>
              {result?.message ?? "Modifiche non salvate."}
            </output>
            {dirty && (
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || blocked}
                className="shrink-0 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-black transition disabled:opacity-50"
              >
                {saving ? "Salvo..." : "Salva"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Card({
  number,
  title,
  where,
  preview,
  children,
}: Readonly<{
  number?: number;
  title: string;
  where: string;
  preview?: React.ReactNode;
  children: React.ReactNode;
}>) {
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface-raised p-4">
      <header className="flex items-start gap-3">
        {number !== undefined && (
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent/15 font-mono text-sm font-semibold text-accent">
            {number}
          </span>
        )}
        <div className="space-y-0.5">
          <h3 className="font-semibold text-ink">{title}</h3>
          <p className="text-xs leading-relaxed text-ink-dim">{where}</p>
        </div>
      </header>
      {preview && (
        <div className="space-y-1">
          <p className="px-1 text-[0.65rem] font-medium uppercase tracking-wide text-ink-faint">Anteprima</p>
          {preview}
        </div>
      )}
      <div className="space-y-4">{children}</div>
    </section>
  );
}

/** Un telefono in miniatura: la sola cornice, il contenuto e' quello vero. */
function PhonePreview({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="mx-auto w-44 rounded-[1.4rem] border-4 border-line bg-stage p-3">
      <div className="flex flex-col gap-1.5 text-center">{children}</div>
    </div>
  );
}

/** Il maxischermo in miniatura: 16:9, nero, testo al centro. */
function ScreenPreview({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="grid aspect-video w-full place-items-center rounded-lg border-2 border-line bg-stage px-6">
      <div className="flex flex-col gap-1 text-center">{children}</div>
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  value,
  max,
  multiline = false,
  onChange,
}: Readonly<{
  id: string;
  label: string;
  hint: string;
  value: string;
  max: number;
  multiline?: boolean;
  onChange: (value: string) => void;
}>) {
  const length = countGraphemes(value);
  const className =
    "w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-ink-faint";

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <label htmlFor={id} className="text-xs font-medium text-ink-dim">
          {label}
        </label>
        <span className={`text-xs tabular-nums ${length > max ? "text-red-400" : "text-ink-faint"}`}>
          {length} / {max}
        </span>
      </div>
      {multiline ? (
        <textarea id={id} value={value} rows={3} onChange={(e) => onChange(e.target.value)} className={className} />
      ) : (
        <input id={id} value={value} onChange={(e) => onChange(e.target.value)} className={className} />
      )}
      <p className="px-1 text-[0.7rem] text-ink-faint">{hint}</p>
    </div>
  );
}
