import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

import { serverConfig } from "../config";
import { jsonError } from "./request";

/**
 * Accesso all'area di gestione (/gestione): una password sola,
 * `ADMIN_PASSWORD`, fuori dal sistema degli account. Nessun utente e' admin.
 *
 * Il cookie non contiene la password: contiene una scadenza e la sua firma
 * HMAC con la password come chiave. Niente da salvare nel database, e
 * cambiare `ADMIN_PASSWORD` su Vercel chiude da solo tutte le sessioni aperte.
 */

export const GESTIONE_COOKIE = "lam_gestione";
const TTL_MS = 12 * 60 * 60 * 1000;

/** Il valore di sviluppo di config.ts: in produzione non deve mai aprire niente. */
const DEV_DEFAULT = "dev-admin-password";
const MIN_LENGTH = 12;

/**
 * L'area si chiude da sola se la password non e' configurata bene in
 * produzione: meglio un'area irraggiungibile che una protetta da un default
 * scritto nel codice.
 */
export function gestioneEnabled(): boolean {
  const password = serverConfig.security.adminPassword;
  if (process.env.NODE_ENV !== "production") return password.length > 0;
  return password !== DEV_DEFAULT && password.length >= MIN_LENGTH;
}

function sign(expiresAt: number): string {
  return createHmac("sha256", serverConfig.security.adminPassword)
    .update(`gestione:${expiresAt}`)
    .digest("base64url");
}

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function passwordMatches(provided: string): boolean {
  return gestioneEnabled() && same(provided, serverConfig.security.adminPassword);
}

/** Vale se la firma torna e la scadenza non e' passata. */
export function gestioneTokenValid(token: string | undefined | null): boolean {
  if (!token || !gestioneEnabled()) return false;
  const [rawExpiry, signature] = token.split(".");
  const expiresAt = Number(rawExpiry);
  if (!signature || !Number.isSafeInteger(expiresAt) || expiresAt < Date.now()) return false;
  return same(signature, sign(expiresAt));
}

export function setGestioneCookie(response: NextResponse): void {
  const expiresAt = Date.now() + TTL_MS;
  response.cookies.set(GESTIONE_COOKIE, `${expiresAt}.${sign(expiresAt)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: Math.floor(TTL_MS / 1000),
    path: "/",
  });
}

export function clearGestioneCookie(response: NextResponse): void {
  response.cookies.set(GESTIONE_COOKIE, "", { httpOnly: true, maxAge: 0, path: "/" });
}

/** Per le route API di /gestione: `null` se si puo' procedere, se no la risposta d'errore. */
export function requireGestione(request: NextRequest): Response | null {
  if (gestioneTokenValid(request.cookies.get(GESTIONE_COOKIE)?.value)) return null;
  return jsonError(401, "Sessione scaduta. Accedi di nuovo.");
}
