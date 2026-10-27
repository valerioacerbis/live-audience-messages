/**
 * Punto d'ingresso del file HTML offline (vedi `build-offline-demo.ts`).
 *
 * Monta esattamente gli stessi componenti di `/display/<chiave>?demo=1`,
 * fuori da Next: la pagina deve funzionare aperta dal disco, con la rete
 * staccata. Frasi, nome e frase finale dell'evento li scrive il builder in
 * `window.__LAM_DEMO__`, dentro lo stesso file.
 */

import { createRoot } from "react-dom/client";

import { DemoStage } from "@/components/display/DemoStage";
import { FullscreenGate } from "@/components/display/DisplayScene";
import type { FillerPhrase } from "@/lib/domain/eventCopy";

interface DemoData {
  name: string;
  closingPhrase: string;
  phrases: FillerPhrase[];
}

const data = (window as unknown as { __LAM_DEMO__: DemoData }).__LAM_DEMO__;

createRoot(document.getElementById("root")!).render(
  <FullscreenGate demo>
    <DemoStage phrases={data.phrases} eventName={data.name} closingPhrase={data.closingPhrase} />
  </FullscreenGate>,
);
