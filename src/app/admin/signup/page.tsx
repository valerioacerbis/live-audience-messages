import { serverConfig } from "@/lib/config";

const ERRORS: Record<string, string> = {
  invalid_invite: "Invito non valido o già usato. Chiedine uno nuovo.",
  username_taken: "Questo nome utente è già preso.",
  invalid_username: "Nome utente: da 3 a 32 caratteri, solo lettere minuscole, numeri, punto, trattino e trattino basso.",
  too_short: `La password deve avere almeno ${serverConfig.accounts.passwordMinLength} caratteri.`,
  too_long: "Password troppo lunga.",
  mismatch: "Le due password non coincidono.",
  server: "Qualcosa è andato storto. Riprova tra un attimo.",
};

const INPUT =
  "w-full rounded-2xl border border-line bg-surface-raised px-4 py-3.5 text-base text-ink outline-none transition placeholder:text-ink-faint focus:border-accent/60";

/**
 * Registrazione su invito. Il codice arriva nel link (`?invito=...`) e
 * viaggia nel form come campo nascosto; senza codice la pagina non offre
 * nemmeno il form.
 */
export default async function AdminSignupPage(props: PageProps<"/admin/signup">) {
  const params = await props.searchParams;
  const invite = typeof params.invito === "string" ? params.invito : "";
  const username = typeof params.u === "string" ? params.u : "";
  const error = typeof params.error === "string" ? ERRORS[params.error] : undefined;

  if (!invite) {
    return (
      <main className="grid min-h-dvh place-items-center px-6">
        <p className="max-w-sm text-center text-sm text-ink-dim">
          Per creare un account serve un link di invito.
        </p>
      </main>
    );
  }

  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <form method="POST" action="/api/admin/signup" className="w-full max-w-sm space-y-4">
        <div className="space-y-1 text-center">
          <h1 className="text-xl font-semibold">Crea il tuo account</h1>
          <p className="text-sm text-ink-dim">Ti servirà per moderare e gestire il tuo evento.</p>
        </div>

        {error && (
          <p role="alert" className="rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {error}
          </p>
        )}

        <input type="hidden" name="invite" value={invite} />

        <input
          name="username"
          defaultValue={username}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          required
          minLength={3}
          maxLength={32}
          placeholder="Nome utente"
          aria-label="Nome utente"
          className={INPUT}
        />
        <input
          type="password"
          name="password"
          autoComplete="new-password"
          required
          minLength={serverConfig.accounts.passwordMinLength}
          placeholder={`Password (almeno ${serverConfig.accounts.passwordMinLength} caratteri)`}
          aria-label="Password"
          className={INPUT}
        />
        <input
          type="password"
          name="confirm"
          autoComplete="new-password"
          required
          placeholder="Ripeti la password"
          aria-label="Ripeti la password"
          className={INPUT}
        />

        <button
          type="submit"
          className="w-full rounded-2xl bg-accent px-6 py-4 text-lg font-semibold text-black transition active:scale-98"
        >
          Crea account
        </button>

        <p className="text-center text-xs text-ink-faint">
          Non c&apos;è recupero via email: annota la password.
        </p>
      </form>
    </main>
  );
}
