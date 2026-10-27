import { describe, expect, it } from "vitest";

import { countAvailablePhrases, pickSyntheticPhrases } from "@/lib/domain/syntheticPhrases";

/**
 * Le frasi non stanno piu' nel codice (ognuno scrive le sue in
 * /admin/settings): qui si prova solo la logica di pesca, su un pool finto.
 */
const POOL = Array.from({ length: 40 }, (_, i) => ({
  body: `Frase pronta numero ${i + 1}`,
  name: i % 2 === 0 ? "Anna" : null,
}));

/** rng deterministico, cosi' i test non dipendono da Math.random. */
function fixedRng(sequence: number[]): () => number {
  let i = 0;
  return () => sequence[i++ % sequence.length]!;
}

const bodies = () => POOL.map((p) => p.body);

describe("pickSyntheticPhrases", () => {
  it("restituisce esattamente il numero richiesto quando il pool basta", () => {
    const result = pickSyntheticPhrases(POOL, [], 10, fixedRng([0.1, 0.5, 0.9]));
    expect(result).toHaveLength(10);
  });

  it("non ripete frasi all'interno dello stesso lotto", () => {
    const result = pickSyntheticPhrases(POOL, [], 10, fixedRng([0.1, 0.3, 0.6, 0.9]));
    expect(new Set(result.map((p) => p.body)).size).toBe(result.length);
  });

  it("evita le frasi gia' usate", () => {
    const used = bodies().slice(0, 5);
    const result = pickSyntheticPhrases(POOL, used, 10, fixedRng([0.2, 0.7]));
    for (const phrase of result) {
      expect(used).not.toContain(phrase.body);
    }
  });

  it("una volta esaurito il pool restituisce meno frasi di quante richieste, mai una ripetuta", () => {
    // Solo 3 frasi ancora inedite: niente ripescaggio dal resto del pool.
    const used = bodies().slice(0, POOL.length - 3);
    const result = pickSyntheticPhrases(POOL, used, 10, fixedRng([0.3, 0.6]));

    expect(result).toHaveLength(3);
    for (const phrase of result) {
      expect(used).not.toContain(phrase.body);
    }
  });

  it("con il pool interamente usato non restituisce nulla", () => {
    const result = pickSyntheticPhrases(POOL, bodies(), 10, fixedRng([0.5]));
    expect(result).toHaveLength(0);
  });
});

describe("pool vuoto", () => {
  it("un evento senza frasi pronte non ne pesca e non ne ha di disponibili", () => {
    expect(pickSyntheticPhrases([], [], 10)).toEqual([]);
    expect(countAvailablePhrases([], [])).toBe(0);
  });
});

describe("countAvailablePhrases", () => {
  it("con nessuna frase usata conta l'intero pool", () => {
    expect(countAvailablePhrases(POOL, [])).toBe(POOL.length);
  });

  it("scende con l'uso e arriva a zero quando il pool e' esaurito", () => {
    expect(countAvailablePhrases(POOL, bodies().slice(0, 10))).toBe(POOL.length - 10);
    expect(countAvailablePhrases(POOL, bodies())).toBe(0);
  });
});
