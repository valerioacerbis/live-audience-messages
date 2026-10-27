import type { FillerPhrase } from "./eventCopy";

/**
 * Frasi pre-scritte per riempire la rotazione del maxischermo quando il
 * pubblico scrive poco.
 *
 * Non stanno piu' nel codice: ogni evento ha le sue, scritte da chi lo
 * gestisce in /admin/settings (`EventCopy.fillerPhrases`). Qui resta solo
 * la logica per pescarle senza ripetizioni.
 *
 * Arrivano gia' entro il limite di caratteri del form pubblico: lo controlla
 * `prepareEventCopy` al salvataggio e `resolveEventCopy` alla lettura.
 */

export type SyntheticPhrase = FillerPhrase;

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

/**
 * Pesca fino a `count` frasi mai usate finora (per testo). Niente
 * ripescaggio dal pool: una volta esaurite, restituisce meno frasi di
 * quante richieste (anche zero) invece di ripetere una frase gia' vista dal
 * pubblico — il pulsante in `/admin` si disabilita da solo a quel punto
 * (vedi `countAvailablePhrases`).
 */
export function pickSyntheticPhrases(
  pool: readonly SyntheticPhrase[],
  usedBodies: readonly string[],
  count: number,
  rng: () => number = Math.random,
): SyntheticPhrase[] {
  if (pool.length === 0 || count <= 0) return [];

  const used = new Set(usedBodies);
  const unused = shuffle(pool.filter((p) => !used.has(p.body)), rng);
  return unused.slice(0, count);
}

/** Quante frasi del pool non sono ancora state usate per questo evento. */
export function countAvailablePhrases(
  pool: readonly SyntheticPhrase[],
  usedBodies: readonly string[],
): number {
  const used = new Set(usedBodies);
  return pool.filter((p) => !used.has(p.body)).length;
}
