import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Primitive crittografiche degli account. Solo `node:crypto`: niente
 * dipendenze in piu' per la parte che non si puo' sbagliare.
 *
 * Non importa `server-only` apposta: la usano anche gli script da riga di
 * comando (`npm run accounts`), che girano fuori da Next.
 */

/**
 * Parametri scrypt: N=2^15, r=8, p=1, 32 MiB di memoria per hash.
 * Abbastanza da rendere costoso un attacco a forza bruta su una copia del
 * database, abbastanza poco da stare sotto i 100 ms su una funzione Vercel
 * (il login avviene una volta, non a ogni richiesta).
 */
const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_LENGTH = 32;
const MAX_MEMORY = 64 * 1024 * 1024;

function derive(password: string, salt: Buffer, n: number, r: number, p: number) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, { N: n, r, p, maxmem: MAX_MEMORY }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

/**
 * Formato `scrypt$N$r$p$salt$hash` (base64url): i parametri viaggiano con
 * l'hash, cosi' alzarli in futuro non invalida le password gia' salvate.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, N, R, P);
  return ["scrypt", N, R, P, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  const [, n, r, p, salt, hash] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(hash, "base64url");
  try {
    const key = await derive(password, Buffer.from(salt, "base64url"), Number(n), Number(r), Number(p));
    return key.length === expected.length && timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

/**
 * Un hash valido ma di una password che nessuno conosce. Quando lo username
 * non esiste si verifica comunque contro questo: il tempo di risposta non
 * dice a chi prova se l'account esiste.
 */
export const DUMMY_PASSWORD_HASH =
  "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

/** Token casuale per cookie di sessione e codici di invito. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/**
 * Nel database finiscono solo hash di token e inviti: chi ne legge una copia
 * non puo' usarli. SHA-256 basta, a differenza delle password: il token ha
 * 256 bit casuali, non c'e' niente da indovinare.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
