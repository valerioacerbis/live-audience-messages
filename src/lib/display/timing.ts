import { publicConfig } from "../config.public";

const { display } = publicConfig;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Quanto resta a schermo un messaggio, ingresso e uscita esclusi.
 *
 * Solo il tempo per leggerlo con calma da lontano, dopo che le lettere sono
 * entrate: una base fissa piu' un tanto per carattere, tra un minimo e un
 * massimo. Non dipende da quanti messaggi aspettano in coda ne' dalla durata
 * del brano: un tempo che si accorcia quando arrivano tanti messaggi rende
 * illeggibili proprio i momenti piu' partecipati, e ogni spettacolo ha la sua
 * durata. Se arrivano piu' messaggi di quanti ne passino, escono in ordine
 * dopo, e lo schermo resta acceso.
 */
export function holdDurationMs(bodyLength: number): number {
  return clamp(
    display.holdBaseMs + bodyLength * display.holdPerCharMs,
    display.holdMinMs,
    display.holdMaxMs,
  );
}

/** Un passaggio completo a schermo: ingresso, lettura, uscita. */
export function cycleDurationMs(bodyLength: number): number {
  return display.enterMs + holdDurationMs(bodyLength) + display.exitMs;
}

/**
 * Quanto dura un giro completo della rotazione, cioe' ogni quanto torna a
 * schermo la stessa frase. E' una stima su frasi di lunghezza tipica: serve
 * a chi modera per confrontarla con il proprio brano, qualunque sia.
 */
export function rotationLoopMs(
  rotating: number,
  typicalLength: number = display.typicalMessageLength,
): number {
  return rotating * cycleDurationMs(typicalLength);
}
