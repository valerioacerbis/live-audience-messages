import { gestioneEnabled } from "@/lib/http/gestione";

export const metadata = { title: "Gestione", robots: { index: false, follow: false } };

const inputClass =
  "w-full rounded-2xl border border-line bg-surface-raised px-4 py-3.5 text-base text-ink outline-none transition placeholder:text-ink-faint focus:border-accent/60";

export default async function GestioneLoginPage(props: PageProps<"/gestione/login">) {
  const params = await props.searchParams;
  const wrongPassword = params.error === "1";
  const enabled = gestioneEnabled();

  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <form method="POST" action="/api/gestione/session" className="w-full max-w-sm space-y-4">
        <div className="space-y-1 text-center">
          <h1 className="text-xl font-semibold">Gestione</h1>
          <p className="text-sm text-ink-dim">Crea e gestisci gli account delle serate.</p>
        </div>

        {!enabled && (
          <p role="alert" className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
            Area disattivata: ADMIN_PASSWORD non è impostata o è troppo corta (minimo 12 caratteri).
          </p>
        )}
        {wrongPassword && enabled && (
          <p role="alert" className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300">
            Password errata.
          </p>
        )}

        <input
          type="password"
          name="password"
          autoComplete="current-password"
          autoFocus
          required
          disabled={!enabled}
          placeholder="Password di gestione"
          aria-label="Password di gestione"
          className={inputClass}
        />

        <button
          type="submit"
          disabled={!enabled}
          className="w-full rounded-2xl bg-accent px-6 py-4 text-lg font-semibold text-black transition active:scale-98 disabled:opacity-50"
        >
          Entra
        </button>
      </form>
    </main>
  );
}
