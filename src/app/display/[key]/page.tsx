import { notFound } from "next/navigation";

import { FullscreenGate } from "@/components/display/DisplayScene";
import { DisplayModeSwitch } from "@/components/display/DisplayModeSwitch";
import { ReadyCount } from "@/components/display/ReadyCount";
import { DISPLAY_KEY_PATTERN } from "@/lib/domain/account";
import { closingPhraseOf, eventCopy, findEventByDisplayKey } from "@/lib/service/messages";

/**
 * Pagina del maxischermo. L'indirizzo contiene la chiave segreta
 * dell'evento: chi ha solo il QR (lo slug pubblico) non arriva qui.
 *
 * `?renderer=basic` sceglie il renderer visuale: allo STEP 2 servira' a
 * confrontare il renderer WebGL con quello base durante il soundcheck.
 *
 * `?demo=1` apre direttamente in modalita' demo: ruotano solo le frasi
 * pre-scritte dell'evento, senza rete e senza moderazione. Dal display vero
 * ci si passa anche col tasto X, senza ricaricare la pagina (vedi
 * `DisplayModeSwitch`): le frasi sono gia' dentro questo HTML. Sta nell'URL e
 * non in `/admin/settings` di proposito: un'impostazione salvata nel
 * database non si potrebbe accendere proprio quando il database e' il pezzo
 * che non risponde.
 */
export default async function DisplayPage(props: PageProps<"/display/[key]">) {
  const { key } = await props.params;
  if (!DISPLAY_KEY_PATTERN.test(key)) notFound();
  const event = await findEventByDisplayKey(key);
  if (!event) notFound();

  const params = await props.searchParams;
  const renderer = typeof params.renderer === "string" ? params.renderer : undefined;
  const demo = params.demo === "1";

  return (
    <FullscreenGate demo={demo} info={demo ? undefined : <ReadyCount displayKey={key} />}>
      <DisplayModeSwitch
        event={{
          slug: event.slug,
          displayKey: event.displayKey,
          name: event.name,
          closingPhrase: closingPhraseOf(event),
          fillerPhrases: eventCopy(event).fillerPhrases,
        }}
        initialDemo={demo}
        rendererName={renderer}
      />
    </FullscreenGate>
  );
}
