import "server-only";

import { randomBytes, randomInt } from "node:crypto";

import { serverConfig } from "../config";
import { getRepository } from "../db";
import {
  DUMMY_PASSWORD_HASH,
  hashPassword,
  hashToken,
  randomToken,
  verifyPassword,
} from "../auth/crypto";
import {
  checkPassword,
  EVENT_NAME_MAX_LENGTH,
  isValidUsername,
  normalizeUsername,
  SLUG_ALPHABET,
  SLUG_LENGTH,
  type PasswordProblem,
} from "../domain/account";
import { countGraphemes, sanitizeText } from "../domain/sanitize";
import type { EventRecord, UserRecord, UserRole } from "../domain/types";

/**
 * Account, sessioni ed eventi dal punto di vista di chi li possiede.
 *
 * Il principio che regge tutto il resto: l'evento su cui agisce il pannello
 * si ricava SEMPRE dalla sessione, mai da un parametro della richiesta.
 * Nessuna route admin accetta uno slug o un id di evento dal browser.
 */

export interface Account {
  user: UserRecord;
  /** `null` finche' l'account non ha creato il suo evento. */
  event: EventRecord | null;
}

/* ------------------------------------------------------------------ */
/* registrazione e accesso                                             */
/* ------------------------------------------------------------------ */

export type SignupError = "invalid_invite" | "username_taken" | "invalid_username" | PasswordProblem;

export async function signup(args: {
  invite: string;
  username: string;
  password: string;
}): Promise<{ ok: true; token: string } | { ok: false; error: SignupError }> {
  const username = normalizeUsername(args.username);
  if (!isValidUsername(username)) return { ok: false, error: "invalid_username" };

  const problem = checkPassword(args.password, serverConfig.accounts.passwordMinLength);
  if (problem) return { ok: false, error: problem };

  const result = await getRepository().redeemInvite({
    codeHash: hashToken(args.invite.trim()),
    username,
    passwordHash: await hashPassword(args.password),
  });
  if (!result.ok) return { ok: false, error: result.reason };

  return { ok: true, token: await openSession(result.user.id) };
}

export async function login(
  rawUsername: string,
  password: string,
): Promise<{ ok: true; token: string } | { ok: false }> {
  const repo = getRepository();
  const user = await repo.getUserByUsername(normalizeUsername(rawUsername));

  // Si verifica sempre, anche senza utente: il tempo di risposta non deve
  // dire a chi prova quali username esistono.
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
  if (!user || !valid || user.disabledAt) return { ok: false };

  return { ok: true, token: await openSession(user.id) };
}

async function openSession(userId: string): Promise<string> {
  const token = randomToken();
  await getRepository().createSession({
    tokenHash: hashToken(token),
    userId,
    expiresAt: new Date(Date.now() + serverConfig.accounts.sessionTtlMs).toISOString(),
  });
  return token;
}

export async function logout(token: string): Promise<void> {
  await getRepository().deleteSession(hashToken(token));
}

/**
 * L'account dietro un cookie di sessione, con il suo evento. Due query: e'
 * il prezzo di ogni richiesta del pannello, che fa polling ogni pochi secondi
 * da uno o due telefoni, non da centinaia.
 */
export async function getAccount(token: string | undefined | null): Promise<Account | null> {
  if (!token) return null;
  const repo = getRepository();
  const user = await repo.getSessionUser(hashToken(token), new Date().toISOString());
  if (!user) return null;
  return { user, event: await repo.getEventByOwner(user.id) };
}

/* ------------------------------------------------------------------ */
/* creazione dell'evento                                               */
/* ------------------------------------------------------------------ */

function randomSlug(): string {
  let slug = "";
  for (let i = 0; i < SLUG_LENGTH; i++) slug += SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)];
  return slug;
}

export function randomDisplayKey(): string {
  return randomBytes(16).toString("hex");
}

export type CreateEventError = "invalid_name" | "already_exists";

/**
 * Crea l'evento dell'account. Un account ne ha uno solo: lo garantisce un
 * vincolo unico nel database, non questo codice, cosi' un doppio tap su
 * "Crea" non produce due eventi.
 */
export async function createEventForUser(
  user: UserRecord,
  rawName: string,
): Promise<{ ok: true; event: EventRecord } | { ok: false; error: CreateEventError }> {
  const name = sanitizeText(rawName);
  if (name.length === 0 || countGraphemes(name) > EVENT_NAME_MAX_LENGTH) {
    return { ok: false, error: "invalid_name" };
  }

  const repo = getRepository();
  // Lo slug e' casuale: una collisione e' improbabilissima, ma se capita si
  // riprova invece di rispondere con un errore a chi ha solo premuto "Crea".
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await repo.createEvent({
      slug: randomSlug(),
      name,
      ownerId: user.id,
      displayKey: randomDisplayKey(),
      moderationMode: "assisted",
    });
    if (result.ok) return { ok: true, event: result.event };
    if (result.reason === "owner_has_event") return { ok: false, error: "already_exists" };
  }
  throw new Error("createEventForUser: nessuno slug libero dopo 5 tentativi");
}

/* ------------------------------------------------------------------ */
/* amministrazione da riga di comando (`npm run accounts`)             */
/* ------------------------------------------------------------------ */

/** Il codice in chiaro esiste solo qui: nel database ne resta l'hash. */
export async function createInvite(): Promise<string> {
  const code = randomToken(18);
  await getRepository().createInvite(hashToken(code));
  return code;
}

async function requireUser(rawUsername: string): Promise<UserRecord> {
  const user = await getRepository().getUserByUsername(normalizeUsername(rawUsername));
  if (!user) throw new Error(`Nessun account "${rawUsername}"`);
  return user;
}

/** Imposta la password e chiude tutte le sessioni aperte di quell'account. */
export async function resetPassword(rawUsername: string, password: string): Promise<void> {
  const problem = checkPassword(password, serverConfig.accounts.passwordMinLength);
  if (problem === "too_short") {
    throw new Error(`La password deve avere almeno ${serverConfig.accounts.passwordMinLength} caratteri`);
  }
  if (problem) throw new Error("Password troppo lunga");

  const user = await requireUser(rawUsername);
  const repo = getRepository();
  await repo.setPasswordHash(user.id, await hashPassword(password));
  await repo.deleteUserSessions(user.id);
}

export async function setAccountDisabled(rawUsername: string, disabled: boolean): Promise<void> {
  const user = await requireUser(rawUsername);
  const repo = getRepository();
  await repo.setUserDisabled(user.id, disabled ? new Date().toISOString() : null);
  if (disabled) await repo.deleteUserSessions(user.id);
}

/** Assegna un evento senza proprietario (es. quello creato prima degli account). */
export async function assignEvent(slug: string, rawUsername: string): Promise<void> {
  const repo = getRepository();
  const user = await requireUser(rawUsername);
  const event = await repo.getEvent(slug);
  if (!event) throw new Error(`Nessun evento con slug "${slug}"`);
  if (event.ownerId && event.ownerId !== user.id) {
    throw new Error(`L'evento "${slug}" appartiene gia' a un altro account`);
  }
  if (await repo.getEventByOwner(user.id)) {
    throw new Error(`"${user.username}" ha gia' un evento`);
  }
  await repo.setEventOwner(event.id, user.id);
}

/* ------------------------------------------------------------------ */
/* amministrazione dal pannello (/admin/accounts, solo `admin`)        */
/*                                                                     */
/* Le route controllano il ruolo prima di chiamare queste funzioni;   */
/* qui si ricontrolla comunque: e' un posto in cui una dimenticanza    */
/* costerebbe troppo.                                                  */
/* ------------------------------------------------------------------ */

export function isAdmin(user: UserRecord): boolean {
  return user.role === "admin" && !user.disabledAt;
}

function assertAdmin(actor: UserRecord): void {
  if (!isAdmin(actor)) throw new Error("Operazione riservata agli admin");
}

export interface AccountSummary {
  id: string;
  username: string;
  role: UserRole;
  createdAt: string;
  disabled: boolean;
  event: { name: string; slug: string } | null;
}

export async function listAccounts(actor: UserRecord): Promise<AccountSummary[]> {
  assertAdmin(actor);
  const rows = await getRepository().listUsers();
  return rows.map(({ user, event }) => ({
    id: user.id,
    username: user.username,
    role: user.role,
    createdAt: user.createdAt,
    disabled: Boolean(user.disabledAt),
    event,
  }));
}

export async function createInviteAs(actor: UserRecord): Promise<string> {
  assertAdmin(actor);
  return createInvite();
}

/**
 * Password temporanea per chi ha dimenticato la sua: mostrata una volta
 * all'admin, che la comunica a voce. Chiude le sessioni aperte.
 * Leggibile e da dettare al telefono: niente caratteri ambigui.
 */
export async function resetPasswordAs(actor: UserRecord, userId: string): Promise<string | null> {
  assertAdmin(actor);
  const repo = getRepository();
  const user = await repo.getUserById(userId);
  if (!user) return null;

  let password = "";
  for (let i = 0; i < 12; i++) password += SLUG_ALPHABET[randomInt(SLUG_ALPHABET.length)];
  await repo.setPasswordHash(user.id, await hashPassword(password));
  await repo.deleteUserSessions(user.id);
  return password;
}

export type SetDisabledError = "not_found" | "self";

/** Un admin non puo' sospendere se stesso: resterebbe chiuso fuori. */
export async function setDisabledAs(
  actor: UserRecord,
  userId: string,
  disabled: boolean,
): Promise<{ ok: true } | { ok: false; error: SetDisabledError }> {
  assertAdmin(actor);
  if (actor.id === userId) return { ok: false, error: "self" };
  const repo = getRepository();
  const user = await repo.getUserById(userId);
  if (!user) return { ok: false, error: "not_found" };
  await repo.setUserDisabled(user.id, disabled ? new Date().toISOString() : null);
  if (disabled) await repo.deleteUserSessions(user.id);
  return { ok: true };
}

/** Solo da terminale: nomina il primo admin, o toglie il ruolo. */
export async function setRole(rawUsername: string, role: UserRole): Promise<void> {
  const user = await requireUser(rawUsername);
  await getRepository().setUserRole(user.id, role);
}
