import { SettingsConsole } from "@/components/admin/SettingsConsole";
import { closingPhraseOf, eventCopy } from "@/lib/service/messages";
import { requireAccountWithEvent } from "../authGate";

export default async function AdminSettingsPage() {
  const { event } = await requireAccountWithEvent();

  return (
    <main className="mx-auto w-full max-w-lg px-4 py-6">
      <SettingsConsole name={event.name} copy={eventCopy(event)} closingPhrase={closingPhraseOf(event)} />
    </main>
  );
}
