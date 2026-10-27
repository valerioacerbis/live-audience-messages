import { notFound } from "next/navigation";

import { QrScreen } from "@/components/display/QrScreen";
import { DISPLAY_KEY_PATTERN } from "@/lib/domain/account";
import { eventCopy, findEventByDisplayKey } from "@/lib/service/messages";

/**
 * Pagina da proiettare prima (e tra un set e l'altro) per invitare il
 * pubblico a scrivere. Quando e' il momento, si passa a `/display/<chiave>`.
 * Stessa chiave segreta del display: e' una schermata di regia.
 */
export default async function QrPage(props: PageProps<"/qr/[key]">) {
  const { key } = await props.params;
  if (!DISPLAY_KEY_PATTERN.test(key)) notFound();
  const event = await findEventByDisplayKey(key);
  if (!event) notFound();

  const copy = eventCopy(event);
  return (
    <QrScreen
      eventName={event.name}
      publicPath={`/e/${event.slug}`}
      title={copy.qrTitle}
      subtitle={copy.qrSubtitle}
    />
  );
}
