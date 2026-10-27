import { countGraphemes, sanitizeName, sanitizeText } from "./sanitize";

/**
 * Testi pubblici di un evento: tutto quello che il pubblico legge sul
 * telefono e sullo schermo del QR, personalizzabile da ogni account.
 *
 * Regola di progetto: un testo rotto non deve mai rompere una pagina. Nel
 * database c'e' un `jsonb` scritto da noi, ma letto come `unknown`: ogni
 * campo viene risolto da solo, e un campo mancante, del tipo sbagliato o
 * troppo lungo ricade sul suo default senza trascinarsi dietro gli altri.
 */

export type CopyKey =
  | "title"
  | "description"
  | "messagePlaceholder"
  | "messageLabel"
  | "namePlaceholder"
  | "submitLabel"
  | "footnote"
  | "thanksEyebrow"
  | "thanksTitle"
  | "thanksBody"
  | "writeAnotherLabel"
  | "qrTitle"
  | "qrSubtitle";

export interface FillerPhrase {
  body: string;
  name: string | null;
}

export type EventCopy = Record<CopyKey, string> & {
  /** Frasi pre-scritte per riempire la rotazione e per la modalita' demo. */
  fillerPhrases: FillerPhrase[];
};

export type CopySection = "public" | "thanks" | "qr";

export interface CopyField {
  key: CopyKey;
  section: CopySection;
  label: string;
  /** In grafemi, come ogni altro limite di testo dell'app. */
  max: number;
  /**
   * Facoltativo: lasciato vuoto, il testo sparisce dalla pagina. Un campo
   * obbligatorio lasciato vuoto torna invece al default, perche' senza
   * (un titolo, l'etichetta di un pulsante) la pagina non si capirebbe.
   */
  optional: boolean;
  multiline: boolean;
  default: string;
}

/** Ordine e raggruppamento sono quelli del form in /admin/settings. */
export const COPY_FIELDS: readonly CopyField[] = [
  {
    key: "title",
    section: "public",
    label: "Titolo",
    max: 80,
    optional: false,
    multiline: false,
    default: "Scrivi un messaggio",
  },
  {
    key: "description",
    section: "public",
    label: "Descrizione",
    max: 300,
    optional: true,
    multiline: true,
    default: "Il tuo messaggio comparirà sul maxischermo.",
  },
  {
    key: "messagePlaceholder",
    section: "public",
    label: "Testo d'esempio nel campo del messaggio",
    max: 120,
    optional: false,
    multiline: false,
    default: "Scrivi qui il tuo messaggio",
  },
  {
    key: "messageLabel",
    section: "public",
    label: "Nome del campo, letto dagli screen reader a chi non vede",
    max: 40,
    optional: false,
    multiline: false,
    default: "Il tuo messaggio",
  },
  {
    key: "namePlaceholder",
    section: "public",
    label: "Testo d'esempio nel campo del nome",
    max: 40,
    optional: false,
    multiline: false,
    default: "Il tuo nome (facoltativo)",
  },
  {
    key: "submitLabel",
    section: "public",
    label: "Pulsante di invio",
    max: 24,
    optional: false,
    multiline: false,
    default: "Invia",
  },
  {
    key: "footnote",
    section: "public",
    label: "Nota sotto il pulsante",
    max: 160,
    optional: true,
    multiline: false,
    default: "Prima di comparire sullo schermo, il messaggio potrebbe essere letto da un moderatore.",
  },
  {
    key: "thanksEyebrow",
    section: "thanks",
    label: "Scritta piccola sopra il titolo",
    max: 40,
    optional: true,
    multiline: false,
    default: "Inviato",
  },
  {
    key: "thanksTitle",
    section: "thanks",
    label: "Titolo",
    max: 80,
    optional: false,
    multiline: false,
    default: "Grazie!",
  },
  {
    key: "thanksBody",
    section: "thanks",
    label: "Testo sotto il titolo",
    max: 300,
    optional: true,
    multiline: true,
    default: "Tra poco il tuo messaggio potrebbe comparire sul maxischermo.",
  },
  {
    key: "writeAnotherLabel",
    section: "thanks",
    label: "Pulsante per scriverne un altro",
    max: 40,
    optional: false,
    multiline: false,
    default: "Scrivine un altro",
  },
  {
    key: "qrTitle",
    section: "qr",
    label: "Titolo",
    max: 60,
    optional: false,
    multiline: false,
    default: "Scrivi sul maxischermo",
  },
  {
    key: "qrSubtitle",
    section: "qr",
    label: "Testo sotto il titolo",
    max: 100,
    optional: true,
    multiline: false,
    default: "Inquadra il codice con il telefono",
  },
];

/** Tetto alle frasi pre-scritte: bastano per ore di rotazione. */
export const FILLER_PHRASES_MAX = 200;

export const DEFAULT_COPY: EventCopy = {
  ...(Object.fromEntries(COPY_FIELDS.map((f) => [f.key, f.default])) as Record<CopyKey, string>),
  fillerPhrases: [],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function resolveFiller(
  raw: unknown,
  limits: { messageMaxLength: number; nameMaxLength: number },
): FillerPhrase[] {
  if (!Array.isArray(raw)) return [];
  const phrases: FillerPhrase[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.body !== "string") continue;
    const body = item.body;
    if (body.length === 0 || countGraphemes(body) > limits.messageMaxLength) continue;
    const name =
      typeof item.name === "string" &&
      item.name.length > 0 &&
      countGraphemes(item.name) <= limits.nameMaxLength
        ? item.name
        : null;
    phrases.push({ body, name });
    if (phrases.length >= FILLER_PHRASES_MAX) break;
  }
  return phrases;
}

/**
 * Dal `jsonb` salvato ai testi da mostrare. Non lancia mai: nel peggiore dei
 * casi restituisce i default.
 */
export function resolveEventCopy(
  raw: unknown,
  limits: { messageMaxLength: number; nameMaxLength: number },
): EventCopy {
  const source = isRecord(raw) ? raw : {};
  const copy: EventCopy = { ...DEFAULT_COPY, fillerPhrases: [] };

  for (const field of COPY_FIELDS) {
    const value = source[field.key];
    if (typeof value !== "string") continue;
    if (countGraphemes(value) > field.max) continue;
    if (value.length === 0 && !field.optional) continue;
    copy[field.key] = value;
  }

  copy.fillerPhrases = resolveFiller(source.fillerPhrases, limits);
  return copy;
}

export type CopyError =
  | { kind: "too_long"; key: CopyKey; max: number }
  | { kind: "filler_too_long"; line: number; max: number }
  | { kind: "filler_too_many"; max: number };

/**
 * Prepara i testi arrivati da /admin/settings per il salvataggio.
 *
 * Al contrario di `resolveEventCopy` qui si rifiuta invece di ripiegare: chi
 * scrive deve sapere che il testo e' troppo lungo, non scoprirlo la sera
 * stessa trovando il default al suo posto. Un campo obbligatorio vuoto non
 * viene salvato, cosi' resta agganciato al default.
 */
export function prepareEventCopy(
  input: Partial<Record<CopyKey, string>> & { fillerPhrases?: FillerPhrase[] },
  limits: { messageMaxLength: number; nameMaxLength: number },
): { ok: true; copy: Record<string, unknown> } | { ok: false; error: CopyError } {
  const copy: Record<string, unknown> = {};

  for (const field of COPY_FIELDS) {
    const raw = input[field.key];
    if (raw === undefined) continue;
    const value = field.multiline ? sanitizeMultiline(raw) : sanitizeText(raw);
    if (countGraphemes(value) > field.max) {
      return { ok: false, error: { kind: "too_long", key: field.key, max: field.max } };
    }
    if (value.length === 0 && !field.optional) continue;
    copy[field.key] = value;
  }

  const filler = input.fillerPhrases ?? [];
  if (filler.length > FILLER_PHRASES_MAX) {
    return { ok: false, error: { kind: "filler_too_many", max: FILLER_PHRASES_MAX } };
  }
  const phrases: FillerPhrase[] = [];
  for (const [index, phrase] of filler.entries()) {
    const body = sanitizeText(phrase.body);
    if (body.length === 0) continue;
    if (countGraphemes(body) > limits.messageMaxLength) {
      return {
        ok: false,
        error: { kind: "filler_too_long", line: index + 1, max: limits.messageMaxLength },
      };
    }
    const name = phrase.name ? sanitizeName(phrase.name) : "";
    const safeName =
      name.length > 0 && countGraphemes(name) <= limits.nameMaxLength ? name : null;
    phrases.push({ body, name: safeName });
  }
  copy.fillerPhrases = phrases;

  return { ok: true, copy };
}

/**
 * Come `sanitizeText`, ma tiene gli a capo: una descrizione su due righe e'
 * una scelta di chi la scrive, non un errore da correggere.
 */
function sanitizeMultiline(input: string): string {
  return input
    .split(/\r?\n/)
    .map((line) => sanitizeText(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Le frasi pre-scritte si scrivono in un'area di testo, una per riga, col
 * nome facoltativo dopo una barra verticale: `Grazie di tutto | Marco`.
 * Lo stesso formato lo legge `npm run offline-demo -- --phrases <file>`.
 */
export function parseFillerPhrases(text: string): FillerPhrase[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const bar = line.lastIndexOf("|");
      if (bar < 0) return { body: line, name: null };
      const body = line.slice(0, bar).trim();
      const name = line.slice(bar + 1).trim();
      return { body, name: name.length > 0 ? name : null };
    })
    .filter((phrase) => phrase.body.length > 0);
}

export function formatFillerPhrases(phrases: readonly FillerPhrase[]): string {
  return phrases.map((p) => (p.name ? `${p.body} | ${p.name}` : p.body)).join("\n");
}
