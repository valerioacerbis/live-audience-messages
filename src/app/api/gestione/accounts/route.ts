import type { NextRequest } from "next/server";
import { z } from "zod";

import { requireGestione } from "@/lib/http/gestione";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http/request";
import { serverConfig } from "@/lib/config";
import {
  createAccount,
  createInvite,
  listAccounts,
  resetPasswordById,
  setDisabledById,
  type CreateAccountError,
} from "@/lib/service/accounts";

/**
 * Gestione degli account, dall'area /gestione: elenco, creazione, inviti,
 * password temporanee, sospensioni. Ogni richiesta verifica il cookie di
 * gestione; nessun account del pannello eventi puo' arrivarci.
 */

export async function GET(request: NextRequest): Promise<Response> {
  const denied = requireGestione(request);
  if (denied) return denied;
  try {
    return jsonOk({ ok: true, accounts: await listAccounts() });
  } catch (error) {
    console.error("[api/gestione/accounts] GET", error);
    return jsonError(500, "Elenco non disponibile.");
  }
}

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), username: z.string().max(64), password: z.string().max(256) }),
  z.object({ action: z.literal("invite") }),
  z.object({ action: z.literal("reset-password"), userId: z.uuid() }),
  z.object({ action: z.literal("disable"), userId: z.uuid() }),
  z.object({ action: z.literal("enable"), userId: z.uuid() }),
]);

function createErrorMessage(error: CreateAccountError): string {
  switch (error) {
    case "invalid_username":
      return "Nome utente non valido: minuscole, numeri, punto, trattino o underscore, da 3 a 32 caratteri.";
    case "username_taken":
      return "Questo nome utente esiste già.";
    case "too_short":
      return `La password deve avere almeno ${serverConfig.accounts.passwordMinLength} caratteri.`;
    default:
      return "Password non valida.";
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  const denied = requireGestione(request);
  if (denied) return denied;

  const body = await readJsonBody(request);
  if (!body.ok) return jsonError(body.status, body.message);
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return jsonError(400, "Richiesta non valida.");
  const data = parsed.data;

  try {
    switch (data.action) {
      case "create": {
        const result = await createAccount(data.username, data.password);
        if (!result.ok) return jsonError(400, createErrorMessage(result.error));
        return jsonOk({ ok: true, username: result.username });
      }
      case "invite":
        return jsonOk({ ok: true, code: await createInvite() });
      case "reset-password": {
        const password = await resetPasswordById(data.userId);
        if (!password) return jsonError(404, "Account non trovato.");
        return jsonOk({ ok: true, password });
      }
      case "disable":
      case "enable": {
        const found = await setDisabledById(data.userId, data.action === "disable");
        if (!found) return jsonError(404, "Account non trovato.");
        return jsonOk({ ok: true });
      }
    }
  } catch (error) {
    console.error("[api/gestione/accounts] POST", error);
    return jsonError(500, "Operazione non riuscita.");
  }
}
