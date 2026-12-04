"use client";

import { useCallback, useEffect, useState } from "react";

import { SLUG_ALPHABET } from "@/lib/domain/account";
import { Help, LinkActions, useOrigin } from "./EventLinks";

/**
 * L'area di gestione (/gestione): crea gli account delle serate e li tiene
 * in ordine. Ci si entra con `ADMIN_PASSWORD`, non con un account.
 *
 * Password temporanee e link d'invito si vedono una volta sola: nel database
 * ne resta solo l'hash, quindi non c'e' modo di rileggerli.
 */

interface Account {
  id: string;
  username: string;
  createdAt: string;
  disabled: boolean;
  event: { name: string; slug: string } | null;
}

async function call(init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch("/api/gestione/accounts", {
    ...init,
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (response.status === 401) {
    window.location.replace("/gestione/login");
    throw new Error("HTTP 401");
  }
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Operazione non riuscita.");
  return data;
}

/** Leggibile e da dettare al telefono: niente caratteri ambigui. */
function generatePassword(): string {
  const bytes = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(bytes, (n) => SLUG_ALPHABET[n % SLUG_ALPHABET.length]).join("");
}

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric" });

const inputClass =
  "w-full rounded-xl border border-line bg-surface px-3 py-3 text-base text-ink outline-none transition placeholder:text-ink-faint focus:border-accent/60";

export function GestioneConsole() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await call();
      setAccounts(data.accounts as Account[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Elenco non disponibile.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void call()
      .then((data) => {
        if (!cancelled) setAccounts(data.accounts as Account[]);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Elenco non disponibile.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex flex-col gap-6 pb-10">
      <header className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Gestione account</h1>
        <form method="POST" action="/api/gestione/logout">
          <button type="submit" className="text-xs text-ink-faint underline underline-offset-2">
            Esci
          </button>
        </form>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}

      <CreateAccount onCreated={load} />
      <Invite onError={setError} />

      <section className="space-y-3">
        <h2 className="px-1 text-sm font-medium text-ink-dim">
          Account{accounts ? ` (${accounts.length})` : ""}
        </h2>
        {!accounts && !error && <p className="px-1 text-sm text-ink-faint">Carico...</p>}
        {accounts?.length === 0 && <p className="px-1 text-sm text-ink-faint">Nessun account ancora.</p>}
        <ul className="space-y-3">
          {accounts?.map((account) => (
            <AccountRow key={account.id} account={account} onChanged={load} onError={setError} />
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Il modo diretto: nome e password li decidi tu e li consegni a chi modera. */
function CreateAccount({ onCreated }: Readonly<{ onCreated: () => Promise<void> }>) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ username: string; password: string } | null>(null);

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await call({
        method: "POST",
        body: JSON.stringify({ action: "create", username, password }),
      });
      setCreated({ username: data.username as string, password });
      setUsername("");
      setPassword("");
      await onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Account non creato.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface-raised p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-ink">Nuovo account</h2>
          <p className="text-xs text-ink-faint">Uno per ogni serata</p>
        </div>
        <Help text="Ogni account ha un solo evento: per un nuovo concerto crea un nuovo account. Comunica nome e password a chi modera: al primo accesso dà un nome all'evento e trova QR, display e moderazione." />
      </div>

      {created && (
        <div className="space-y-1 rounded-xl bg-emerald-500/10 px-3 py-2">
          <p className="text-xs text-emerald-300">Account creato. Annotali adesso, la password non si può rivedere:</p>
          <p className="select-all font-mono text-sm text-emerald-200">
            {created.username} · {created.password}
          </p>
        </div>
      )}

      <form onSubmit={(e) => void submit(e)} className="space-y-2">
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          required
          placeholder="Nome utente, es. concerto-milano"
          aria-label="Nome utente"
          className={inputClass}
        />
        <div className="flex gap-2">
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            spellCheck={false}
            required
            placeholder="Password"
            aria-label="Password"
            className={`${inputClass} font-mono`}
          />
          <button
            type="button"
            onClick={() => setPassword(generatePassword())}
            className="shrink-0 rounded-xl border border-line px-4 text-sm font-medium text-ink-dim transition active:bg-line"
          >
            Genera
          </button>
        </div>
        {error && <p className="text-xs text-red-300">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-accent px-6 py-3 font-semibold text-black transition active:scale-98 disabled:opacity-60"
        >
          {busy ? "Creo l'account..." : "Crea account"}
        </button>
      </form>
    </section>
  );
}

/** L'alternativa: un link con cui chi riceve sceglie da sé nome e password. */
function Invite({ onError }: Readonly<{ onError: (message: string | null) => void }>) {
  const origin = useOrigin();
  const [invite, setInvite] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    onError(null);
    try {
      const data = await call({ method: "POST", body: JSON.stringify({ action: "invite" }) });
      setInvite(data.code as string);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Invito non creato.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-line p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-ink">Oppure manda un invito</h2>
          <p className="text-xs text-ink-faint">Nome e password li sceglie chi lo riceve</p>
        </div>
        <Help text="Il link vale per una sola registrazione e non si può rivedere: copialo subito. Se lo perdi, generane un altro." />
      </div>
      {invite && origin ? (
        <>
          <LinkActions url={`${origin}/admin/signup?invito=${invite}`} primary="Apri l'invito" />
          <button
            type="button"
            onClick={() => setInvite(null)}
            className="w-full text-center text-xs text-ink-faint underline underline-offset-2"
          >
            Un altro invito
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => void create()}
          disabled={busy}
          className="w-full rounded-xl border border-line py-3 text-sm font-medium text-ink-dim transition active:bg-line disabled:opacity-60"
        >
          {busy ? "Creo l'invito..." : "Genera link d'invito"}
        </button>
      )}
    </section>
  );
}

function AccountRow({
  account,
  onChanged,
  onError,
}: Readonly<{
  account: Account;
  onChanged: () => Promise<void>;
  onError: (message: string | null) => void;
}>) {
  /** Azioni che chiedono un secondo tap: un tocco per sbaglio non deve agire. */
  const [armed, setArmed] = useState<"reset" | "disable" | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState<string | null>(null);

  function arm(action: "reset" | "disable") {
    setArmed(action);
    window.setTimeout(() => setArmed((current) => (current === action ? null : current)), 4000);
  }

  async function run(body: Record<string, string>) {
    setBusy(true);
    onError(null);
    try {
      const data = await call({ method: "POST", body: JSON.stringify(body) });
      if (typeof data.password === "string") setPassword(data.password);
      await onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Operazione non riuscita.");
    } finally {
      setBusy(false);
      setArmed(null);
    }
  }

  return (
    <li
      className={`space-y-3 rounded-2xl border border-line bg-surface-raised p-4 ${
        account.disabled ? "opacity-60" : ""
      }`}
    >
      <div className="min-w-0">
        <p className="truncate font-medium text-ink">{account.username}</p>
        <p className="truncate text-sm text-ink-dim">
          {account.event ? account.event.name : "Nessun evento ancora"}
        </p>
        <p className="text-xs text-ink-faint">
          Dal {dateFormat.format(new Date(account.createdAt))}
          {account.disabled && " · sospeso"}
        </p>
      </div>

      {password && (
        <div className="space-y-1 rounded-xl bg-emerald-500/10 px-3 py-2">
          <p className="text-xs text-emerald-300">
            Nuova password, da comunicare a {account.username}. Non si può rivedere:
          </p>
          <p className="select-all font-mono text-lg tracking-wider text-emerald-200">{password}</p>
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            armed === "reset" ? void run({ action: "reset-password", userId: account.id }) : arm("reset")
          }
          className={`flex-1 rounded-xl border py-2.5 text-xs font-medium transition disabled:opacity-60 ${
            armed === "reset" ? "border-accent bg-accent/15 text-accent" : "border-line text-ink-dim"
          }`}
        >
          {armed === "reset" ? "Tocca di nuovo: nuova password" : "Reimposta password"}
        </button>
        {account.disabled ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run({ action: "enable", userId: account.id })}
            className="flex-1 rounded-xl border border-emerald-500/40 py-2.5 text-xs font-medium text-emerald-400 transition disabled:opacity-60"
          >
            Riattiva
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              armed === "disable" ? void run({ action: "disable", userId: account.id }) : arm("disable")
            }
            className={`flex-1 rounded-xl border py-2.5 text-xs font-medium transition disabled:opacity-60 ${
              armed === "disable" ? "border-red-500 bg-red-500/20 text-red-200" : "border-red-500/40 text-red-400"
            }`}
          >
            {armed === "disable" ? "Tocca di nuovo: sospendi" : "Sospendi"}
          </button>
        )}
      </div>
    </li>
  );
}
