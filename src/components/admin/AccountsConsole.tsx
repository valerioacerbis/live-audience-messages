"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import type { UserRole } from "@/lib/domain/types";
import { LinkRow, useOrigin } from "./EventLinks";

/**
 * Pannello degli admin: inviti e account. Sostituisce `npm run accounts`
 * per le operazioni di tutti i giorni (il terminale resta come riserva).
 *
 * Il codice d'invito e la password temporanea si vedono una volta sola:
 * nel database ne resta solo l'hash, quindi non c'e' modo di rileggerli.
 */

interface Account {
  id: string;
  username: string;
  role: UserRole;
  createdAt: string;
  disabled: boolean;
  event: { name: string; slug: string } | null;
}

async function call(init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch("/api/admin/accounts", {
    ...init,
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (response.status === 401) {
    window.location.replace("/admin/login");
    throw new Error("HTTP 401");
  }
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : "Operazione non riuscita.");
  return data;
}

const dateFormat = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "short", year: "numeric" });

export function AccountsConsole({ currentUserId }: Readonly<{ currentUserId: string }>) {
  const origin = useOrigin();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await call();
      setAccounts(data.accounts as Account[]);
      setError(null);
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

  async function createInvite() {
    setInviting(true);
    setError(null);
    try {
      const data = await call({ method: "POST", body: JSON.stringify({ action: "invite" }) });
      setInvite(data.code as string);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invito non creato.");
    } finally {
      setInviting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-10">
      <header className="flex items-baseline justify-between">
        <h1 className="text-xl font-semibold">Account</h1>
        <Link href="/admin/menu" className="text-xs text-ink-faint underline underline-offset-2">
          &larr; Menu
        </Link>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}

      <section className="space-y-3">
        <h2 className="px-1 text-sm font-medium text-ink-dim">Inviti</h2>
        <button
          type="button"
          onClick={() => void createInvite()}
          disabled={inviting}
          className="w-full rounded-2xl bg-accent px-6 py-4 text-lg font-semibold text-black transition active:scale-98 disabled:opacity-60"
        >
          {inviting ? "Creo l'invito..." : "Genera invito"}
        </button>
        {invite && origin && (
          <LinkRow
            label="Link di invito"
            hint="Vale per un solo account. Copialo adesso: non si può rivedere. La password la sceglie chi lo riceve."
            url={`${origin}/admin/signup?invito=${invite}`}
          />
        )}
      </section>

      <section className="space-y-3">
        <h2 className="px-1 text-sm font-medium text-ink-dim">
          Account{accounts ? ` (${accounts.length})` : ""}
        </h2>
        {!accounts && !error && <p className="px-1 text-sm text-ink-faint">Carico...</p>}
        <ul className="space-y-3">
          {accounts?.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              isSelf={account.id === currentUserId}
              onChanged={load}
              onError={setError}
            />
          ))}
        </ul>
      </section>
    </div>
  );
}

function AccountRow({
  account,
  isSelf,
  onChanged,
  onError,
}: Readonly<{
  account: Account;
  isSelf: boolean;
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
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">
            {account.username}
            {isSelf && <span className="text-ink-faint"> (tu)</span>}
          </p>
          <p className="truncate text-sm text-ink-dim">
            {account.event ? account.event.name : "Nessun evento ancora"}
          </p>
          <p className="text-xs text-ink-faint">
            Dal {dateFormat.format(new Date(account.createdAt))}
            {account.disabled && " · sospeso"}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 font-mono text-[0.7rem] font-medium ${
            account.role === "admin" ? "bg-accent/15 text-accent" : "bg-line text-ink-dim"
          }`}
        >
          {account.role}
        </span>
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
        {!isSelf &&
          (account.disabled ? (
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
                armed === "disable"
                  ? "border-red-500 bg-red-500/20 text-red-200"
                  : "border-red-500/40 text-red-400"
              }`}
            >
              {armed === "disable" ? "Tocca di nuovo: sospendi" : "Sospendi"}
            </button>
          ))}
      </div>
    </li>
  );
}
