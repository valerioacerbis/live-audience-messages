/**
 * Regole degli account, senza dipendenze: le condividono il form di
 * registrazione, il server e lo script `npm run accounts`.
 */

export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

/**
 * Lo username si confronta sempre in minuscolo: "Valerio" e "valerio" sono
 * la stessa persona, e chi accede dal telefono al buio non deve ricordarsi
 * con che maiuscole si e' registrato.
 */
export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return USERNAME_PATTERN.test(username);
}

/** Tetto alto ma finito: scrypt su un megabyte di password e' un DoS gratis. */
export const PASSWORD_MAX_LENGTH = 200;

export type PasswordProblem = "too_short" | "too_long";

export function checkPassword(password: string, minLength: number): PasswordProblem | null {
  if (password.length < minLength) return "too_short";
  if (password.length > PASSWORD_MAX_LENGTH) return "too_long";
  return null;
}

/**
 * Slug pubblico di un evento: quello stampato nel QR. Corto (il QR resta
 * meno denso, quindi leggibile da piu' lontano) e senza caratteri che si
 * confondono a voce o a occhio (0/o, 1/l/i).
 */
export const SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const SLUG_LENGTH = 8;
export const EVENT_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** La chiave del display: 32 caratteri esadecimali, 128 bit casuali. */
export const DISPLAY_KEY_PATTERN = /^[a-f0-9]{32}$/;

export const EVENT_NAME_MAX_LENGTH = 60;
