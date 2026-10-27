import type { NextRequest } from "next/server";
import { z } from "zod";

import { DISPLAY_KEY_PATTERN } from "@/lib/domain/account";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http/request";
import { markDisplayed } from "@/lib/service/admin";
import { findEventByDisplayKey } from "@/lib/service/messages";

/**
 * Telemetria del display: quali messaggi sono davvero andati in onda.
 *
 * Deliberatamente best-effort. Se fallisce, lo spettacolo continua: e' un
 * dato che serve per l'export di fine serata, non per far funzionare niente.
 * Richiede la chiave del display, e tocca solo i messaggi di quell'evento.
 */
const schema = z.object({
  key: z.string().regex(DISPLAY_KEY_PATTERN),
  ids: z.array(z.uuid()).min(1).max(100),
});

export async function POST(request: NextRequest): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return jsonError(body.status, body.message);

  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return jsonError(400, "Richiesta non valida.");

  try {
    const event = await findEventByDisplayKey(parsed.data.key);
    if (event) await markDisplayed(event, parsed.data.ids);
  } catch (error) {
    console.warn("[api/messages/seen]", error);
  }
  return jsonOk({ ok: true });
}
