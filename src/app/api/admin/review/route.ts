import type { NextRequest } from "next/server";

import { requireEvent } from "@/lib/http/account";
import { jsonError, jsonOk } from "@/lib/http/request";
import { getReviewSnapshot } from "@/lib/service/admin";

/**
 * Messaggi gia' decisi (approvati e bloccati): la pagina di revisione per
 * correggere un errore, non per moderarne uno nuovo (quello resta in
 * `/api/admin/queue`).
 */
export async function GET(request: NextRequest): Promise<Response> {
  try {
    const auth = await requireEvent(request);
    if ("response" in auth) return auth.response;
    return jsonOk({ ok: true, ...(await getReviewSnapshot(auth.event)) });
  } catch (error) {
    console.error("[api/admin/review]", error);
    return jsonError(500, "Revisione non disponibile.");
  }
}
