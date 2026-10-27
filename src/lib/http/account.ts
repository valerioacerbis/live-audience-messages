import "server-only";

import type { NextRequest, NextResponse } from "next/server";

import { serverConfig } from "../config";
import type { EventRecord } from "../domain/types";
import { getAccount, isAdmin, type Account } from "../service/accounts";
import { jsonError, SESSION_COOKIE } from "./request";

/** L'account dietro la richiesta, o `null` se il cookie manca o non vale. */
export async function accountFromRequest(request: NextRequest): Promise<Account | null> {
  return getAccount(request.cookies.get(SESSION_COOKIE)?.value);
}

/**
 * Per le route del pannello che lavorano sull'evento: o l'account con il suo
 * evento, o la risposta d'errore gia' pronta. L'evento viene da qui e da
 * nessun'altra parte.
 */
export async function requireEvent(
  request: NextRequest,
): Promise<{ account: Account; event: EventRecord } | { response: Response }> {
  const account = await accountFromRequest(request);
  if (!account) return { response: jsonError(401, "Sessione scaduta. Accedi di nuovo.") };
  if (!account.event) return { response: jsonError(409, "Crea prima il tuo evento.") };
  return { account, event: account.event };
}

/**
 * Per le route riservate all'admin. Un organizer riceve 403: sa gia' di
 * essere dentro, quindi non c'e' niente da nascondere sull'esistenza della
 * route, ma non puo' usarla.
 */
export async function requireAdmin(
  request: NextRequest,
): Promise<{ account: Account } | { response: Response }> {
  const account = await accountFromRequest(request);
  if (!account) return { response: jsonError(401, "Sessione scaduta. Accedi di nuovo.") };
  if (!isAdmin(account.user)) return { response: jsonError(403, "Riservato agli admin.") };
  return { account };
}

export function setSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: Math.floor(serverConfig.accounts.sessionTtlMs / 1000),
    path: "/",
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, maxAge: 0, path: "/" });
}
