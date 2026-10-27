import type { NextRequest } from "next/server";

import { publicConfig } from "@/lib/config.public";
import { serverConfig } from "@/lib/config";
import { hasDiagnosticsAccess, jsonOk } from "@/lib/http/request";
import { getRepository } from "@/lib/db";

/**
 * Soglie effettive del rate limit, in forma leggibile.
 *
 * Servono a rispondere con certezza a "cosa sta girando in produzione?" senza
 * dedurlo dal comportamento: le variabili d'ambiente di Vercel scavalcano i
 * default del codice, e l'unico modo onesto di saperlo e' chiederlo al server
 * che risponde davvero.
 */
function rateLimitSummary() {
  const { enabled, session, ip, global } = serverConfig.rateLimit;
  const window = (ms: number) => `${Math.round(ms / 1000)}s`;
  const scope = (max: number, windowMs: number) =>
    max > 0 ? `${max} / ${window(windowMs)}` : "spento";

  return {
    enabled,
    session: scope(session.max, session.windowMs),
    ip: scope(ip.max, ip.windowMs),
    global: scope(global.max, global.windowMs),
  };
}

/**
 * Diagnostica, e anche il bersaglio del cron di warm-up: una funzione
 * serverless fredda paga qualche centinaio di millisecondi sulla prima
 * richiesta della serata, e non voglio che a pagarli sia la prima persona
 * che scrive.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const started = Date.now();

  try {
    // Una query vera sul database, senza toccare nessun evento: con piu'
    // account non esiste piu' "l'evento" di cui dare lo stato. Quello di
    // ciascuno lo vede il suo pannello.
    await getRepository().ping();

    return jsonOk({
      ok: true,
      drivers: { db: serverConfig.db.driver, realtime: publicConfig.realtime.driver },
      // Solo con la chiave di diagnostica: le soglie dicono a chi volesse
      // abusarne quanto spazio ha prima di essere fermato. Il pinger di
      // warm-up chiama senza chiave e riceve tutto il resto.
      ...(hasDiagnosticsAccess(request) ? { rateLimit: rateLimitSummary() } : {}),
      latencyMs: Date.now() - started,
    });
  } catch (error) {
    console.error("[api/health]", error);
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "errore sconosciuto" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
