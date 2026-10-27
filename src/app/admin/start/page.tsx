import { EventGuide } from "@/components/admin/EventGuide";
import { OperatorHeartbeat } from "@/components/admin/OperatorHeartbeat";
import { requireAccountWithEvent } from "../authGate";

/**
 * Istruzioni per l'uso dell'evento. `?nuovo=1` arriva dalla creazione
 * dell'evento: stessa pagina, con il titolo di benvenuto.
 */
export default async function AdminStartPage(props: PageProps<"/admin/start">) {
  const { event } = await requireAccountWithEvent();
  const params = await props.searchParams;

  return (
    <main className="mx-auto w-full max-w-lg px-4 py-8">
      <OperatorHeartbeat />
      <EventGuide
        slug={event.slug}
        displayKey={event.displayKey}
        eventName={event.name}
        firstTime={params.nuovo === "1"}
      />
    </main>
  );
}
