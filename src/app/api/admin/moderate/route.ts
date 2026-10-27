import type { NextRequest } from "next/server";
import { z } from "zod";

import { requireEvent } from "@/lib/http/account";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http/request";
import { moderateMessage } from "@/lib/service/admin";

const schema = z.object({
  id: z.uuid(),
  action: z.enum(["approve", "reject", "remove"]),
});

export async function POST(request: NextRequest): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return jsonError(body.status, body.message);

  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return jsonError(400, "Richiesta non valida.");

  try {
    const auth = await requireEvent(request);
    if ("response" in auth) return auth.response;

    // Un id di un altro evento risponde come un id inesistente: non si
    // conferma nemmeno che esista.
    const result = await moderateMessage(auth.event, parsed.data.id, parsed.data.action);
    if (!result.ok) return jsonError(404, "Messaggio non trovato.");
    return jsonOk({ ok: true });
  } catch (error) {
    console.error("[api/admin/moderate]", error);
    return jsonError(500, "Operazione non riuscita.");
  }
}
