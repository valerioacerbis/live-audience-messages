import type { NextRequest } from "next/server";
import { z } from "zod";

import { requireAdmin } from "@/lib/http/account";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http/request";
import {
  createInviteAs,
  listAccounts,
  resetPasswordAs,
  setDisabledAs,
} from "@/lib/service/accounts";

/**
 * Gestione degli account, solo per gli admin: elenco, inviti, password
 * temporanee, sospensioni. E' l'equivalente da pannello di
 * `npm run accounts`.
 */

export async function GET(request: NextRequest): Promise<Response> {
  try {
    const auth = await requireAdmin(request);
    if ("response" in auth) return auth.response;
    return jsonOk({ ok: true, accounts: await listAccounts(auth.account.user) });
  } catch (error) {
    console.error("[api/admin/accounts] GET", error);
    return jsonError(500, "Elenco non disponibile.");
  }
}

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("invite") }),
  z.object({ action: z.literal("reset-password"), userId: z.uuid() }),
  z.object({ action: z.literal("disable"), userId: z.uuid() }),
  z.object({ action: z.literal("enable"), userId: z.uuid() }),
]);

export async function POST(request: NextRequest): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return jsonError(body.status, body.message);

  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return jsonError(400, "Richiesta non valida.");

  try {
    const auth = await requireAdmin(request);
    if ("response" in auth) return auth.response;
    const actor = auth.account.user;
    const data = parsed.data;

    switch (data.action) {
      case "invite":
        return jsonOk({ ok: true, code: await createInviteAs(actor) });
      case "reset-password": {
        const password = await resetPasswordAs(actor, data.userId);
        if (!password) return jsonError(404, "Account non trovato.");
        return jsonOk({ ok: true, password });
      }
      case "disable":
      case "enable": {
        const result = await setDisabledAs(actor, data.userId, data.action === "disable");
        if (!result.ok) {
          return result.error === "self"
            ? jsonError(400, "Non puoi sospendere il tuo stesso account.")
            : jsonError(404, "Account non trovato.");
        }
        return jsonOk({ ok: true });
      }
    }
  } catch (error) {
    console.error("[api/admin/accounts] POST", error);
    return jsonError(500, "Operazione non riuscita.");
  }
}
