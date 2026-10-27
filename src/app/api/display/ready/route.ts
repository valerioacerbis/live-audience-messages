import type { NextRequest } from "next/server";

import { DISPLAY_KEY_PATTERN } from "@/lib/domain/account";
import { jsonError, jsonOk } from "@/lib/http/request";
import { getReadyCount } from "@/lib/service/admin";
import { findEventByDisplayKey } from "@/lib/service/messages";

/**
 * Quante frasi sono pronte a girare: il numero sotto "Entra in scena" su
 * /display, prima che il motore del display parta. Prima lo dava
 * `/api/health`, che con piu' eventi non sa piu' di quale evento parlare.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!DISPLAY_KEY_PATTERN.test(key)) return jsonError(400, "Parametri non validi.");

  try {
    const event = await findEventByDisplayKey(key);
    if (!event) return jsonError(404, "Display non trovato.");
    return jsonOk({ ok: true, ...(await getReadyCount(event)) });
  } catch (error) {
    console.error("[api/display/ready]", error);
    return jsonError(500, "Conteggio non disponibile.");
  }
}
