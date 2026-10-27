import { AdminConsole } from "@/components/admin/AdminConsole";
import Link from "next/link";

import { EVENT_NAME_MAX_LENGTH } from "@/lib/domain/account";
import { isAdmin } from "@/lib/service/accounts";
import { requireAccount } from "./authGate";

const CREATE_ERRORS: Record<string, string> = {
  invalid_name: `Scrivi un nome, al massimo ${EVENT_NAME_MAX_LENGTH} caratteri.`,
  server: "Non è stato possibile creare l'evento. Riprova.",
};

export default async function AdminPage(props: PageProps<"/admin">) {
  const { user, event } = await requireAccount();
  const admin = isAdmin(user);

  if (!event) {
    const params = await props.searchParams;
    const error = typeof params.error === "string" ? CREATE_ERRORS[params.error] : undefined;
    return <CreateEvent error={error} showAccounts={admin} />;
  }

  return (
    <main className="mx-auto w-full max-w-lg px-4 py-6">
      <AdminConsole />
    </main>
  );
}

/**
 * Primo accesso: l'account non ha ancora un evento. Un solo campo, il nome:
 * slug e chiave del display li genera il server, i testi partono dai
 * default e si cambiano dopo in Impostazioni.
 */
function CreateEvent({ error, showAccounts }: Readonly<{ error?: string; showAccounts: boolean }>) {
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <form method="POST" action="/api/admin/event" className="w-full max-w-sm space-y-4">
        <div className="space-y-1 text-center">
          <h1 className="text-xl font-semibold">Crea il tuo QR</h1>
          <p className="text-sm text-ink-dim">
            Dai un nome al tuo evento. Testi, link e QR da stampare li trovi poi in Impostazioni.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </p>
        )}

        <input
          name="name"
          required
          autoFocus
          maxLength={EVENT_NAME_MAX_LENGTH}
          placeholder="Es. Concerto d’estate — Teatro Comunale"
          aria-label="Nome dell'evento"
          className="w-full rounded-2xl border border-line bg-surface-raised px-4 py-3.5 text-base text-ink outline-none transition placeholder:text-ink-faint focus:border-accent/60"
        />

        <button
          type="submit"
          className="w-full rounded-2xl bg-accent px-6 py-4 text-lg font-semibold text-black transition active:scale-98"
        >
          Crea
        </button>

        {showAccounts && (
          <p className="text-center text-xs">
            <Link href="/admin/accounts" className="text-ink-faint underline underline-offset-2">
              Gestisci gli account e gli inviti
            </Link>
          </p>
        )}
      </form>
    </main>
  );
}
