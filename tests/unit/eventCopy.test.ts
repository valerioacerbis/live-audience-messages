import { describe, expect, it } from "vitest";

import {
  COPY_FIELDS,
  DEFAULT_COPY,
  formatFillerPhrases,
  parseFillerPhrases,
  prepareEventCopy,
  resolveEventCopy,
} from "@/lib/domain/eventCopy";

const LIMITS = { messageMaxLength: 80, nameMaxLength: 24 };

describe("resolveEventCopy", () => {
  it("senza testi salvati restituisce i default", () => {
    expect(resolveEventCopy({}, LIMITS)).toEqual(DEFAULT_COPY);
    expect(resolveEventCopy(null, LIMITS)).toEqual(DEFAULT_COPY);
    expect(resolveEventCopy("spazzatura", LIMITS)).toEqual(DEFAULT_COPY);
  });

  it("un campo rotto ricade sul suo default senza trascinarsi dietro gli altri", () => {
    const copy = resolveEventCopy(
      { title: "Tributo a Vasco", submitLabel: 42, thanksTitle: "x".repeat(500) },
      LIMITS,
    );
    expect(copy.title).toBe("Tributo a Vasco");
    expect(copy.submitLabel).toBe(DEFAULT_COPY.submitLabel);
    expect(copy.thanksTitle).toBe(DEFAULT_COPY.thanksTitle);
  });

  it("un campo facoltativo vuoto resta vuoto, uno obbligatorio vuoto torna al default", () => {
    const copy = resolveEventCopy({ description: "", title: "" }, LIMITS);
    expect(copy.description).toBe("");
    expect(copy.title).toBe(DEFAULT_COPY.title);
  });

  it("scarta le frasi pronte malformate o troppo lunghe, tiene le altre", () => {
    const copy = resolveEventCopy(
      {
        fillerPhrases: [
          { body: "Buona", name: "Marco" },
          { body: "y".repeat(81), name: null },
          { nome: "senza corpo" },
          "una stringa",
          { body: "Senza nome" },
        ],
      },
      LIMITS,
    );
    expect(copy.fillerPhrases).toEqual([
      { body: "Buona", name: "Marco" },
      { body: "Senza nome", name: null },
    ]);
  });
});

describe("prepareEventCopy", () => {
  it("rifiuta un testo oltre il limite invece di troncarlo", () => {
    const title = COPY_FIELDS.find((f) => f.key === "title")!;
    const result = prepareEventCopy({ title: "ab".repeat(title.max) }, LIMITS);
    expect(result).toEqual({ ok: false, error: { kind: "too_long", key: "title", max: title.max } });
  });

  it("indica la riga della frase pronta troppo lunga", () => {
    const result = prepareEventCopy(
      { fillerPhrases: [{ body: "ok", name: null }, { body: "ab".repeat(41), name: null }] },
      LIMITS,
    );
    expect(result).toEqual({ ok: false, error: { kind: "filler_too_long", line: 2, max: 80 } });
  });

  it("non salva i campi obbligatori vuoti, cosi' restano agganciati al default", () => {
    const result = prepareEventCopy({ title: "  ", description: "" }, LIMITS);
    expect(result.ok && result.copy).toEqual({ description: "", fillerPhrases: [] });
  });

  it("ripulisce i testi come i messaggi del pubblico, tenendo gli a capo dove servono", () => {
    const result = prepareEventCopy(
      { title: "  Ciao‮mondo  ", description: "Riga uno\n\n\n\nRiga due" },
      LIMITS,
    );
    expect(result.ok && result.copy.title).toBe("Ciaomondo");
    expect(result.ok && result.copy.description).toBe("Riga uno\n\nRiga due");
  });
});

describe("frasi pronte in formato testo", () => {
  it("una per riga, il nome dopo l'ultima barra verticale", () => {
    expect(parseFillerPhrases("Prima | Anna\n\n  Seconda  \nTerza | \n")).toEqual([
      { body: "Prima", name: "Anna" },
      { body: "Seconda", name: null },
      { body: "Terza", name: null },
    ]);
  });

  it("formattare e rileggere restituisce le stesse frasi", () => {
    const phrases = [
      { body: "Una", name: "Marco" },
      { body: "Due", name: null },
    ];
    expect(parseFillerPhrases(formatFillerPhrases(phrases))).toEqual(phrases);
  });
});
