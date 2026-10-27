"use client";

import type { FillerPhrase } from "@/lib/domain/eventCopy";
import { useDemoEngine } from "@/lib/display/useDemoEngine";
import { DisplayScene } from "./DisplayScene";

/**
 * Il display in modalita' demo (`/display/<chiave>?demo=1`, e il file HTML
 * offline).
 *
 * Solo le frasi pre-scritte dell'evento, a rotazione, senza nessuna richiesta
 * di rete: arrivano come prop, gia' dentro l'HTML della pagina. E' la
 * finestra di riserva per quando il display vero non risponde. Da qui non
 * deve essere importato niente che parli col server — c'e' un test che lo
 * controlla (`tests/unit/demo.test.ts`).
 */
export function DemoStage({
  phrases,
  eventName,
  closingPhrase,
  rendererName,
}: {
  phrases: readonly FillerPhrase[];
  eventName: string;
  closingPhrase: string;
  rendererName?: string;
}) {
  const state = useDemoEngine(phrases, closingPhrase);
  return <DisplayScene state={state} status="demo" eventName={eventName} rendererName={rendererName} />;
}
