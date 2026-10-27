import { revalidatePath } from "next/cache";
import type { NextRequest } from "next/server";
import { z } from "zod";

import { serverConfig } from "@/lib/config";
import { COPY_FIELDS, type CopyKey } from "@/lib/domain/eventCopy";
import { requireEvent } from "@/lib/http/account";
import { jsonError, jsonOk, readJsonBody } from "@/lib/http/request";
import {
  addSyntheticMessages,
  clearDisplay,
  closeEvent,
  purgeMessages,
  reopenEvent,
  setClosingPhrase,
  setEventTexts,
  setModerationMode,
  type SetEventTextsResult,
} from "@/lib/service/admin";

const copyKeys = COPY_FIELDS.map((f) => f.key) as [CopyKey, ...CopyKey[]];

/**
 * Nessuna azione accetta un evento dal browser: si agisce sempre su quello
 * dell'account della sessione (`requireEvent`).
 */
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set-mode"),
    mode: z.enum(["manual", "assisted", "auto"]),
  }),
  z.object({
    action: z.literal("set-closing-phrase"),
    // Solo un tetto di sicurezza contro un payload assurdo: il vero limite
    // (in grafemi, configurabile) e' applicato da `setClosingPhrase`.
    phrase: z.string().max(1000),
  }),
  z.object({
    action: z.literal("set-texts"),
    name: z.string().max(1000),
    // Stessa logica: tetti larghi qui, i limiti veri li applica
    // `prepareEventCopy` e tornano come errore leggibile.
    copy: z.partialRecord(z.enum(copyKeys), z.string().max(2000)),
    fillerPhrases: z
      .array(z.object({ body: z.string().max(1000), name: z.string().max(200).nullable() }))
      .max(1000),
    closingPhrase: z.string().max(1000).optional(),
  }),
  z.object({ action: z.literal("clear") }),
  z.object({ action: z.literal("purge") }),
  z.object({ action: z.literal("add-synthetic") }),
  z.object({ action: z.literal("end-event") }),
  z.object({ action: z.literal("reopen-event") }),
]);

function textsErrorMessage(result: Extract<SetEventTextsResult, { ok: false }>): string {
  const { error } = result;
  switch (error.kind) {
    case "invalid_name":
      return `Il nome dell'evento è obbligatorio e non può superare ${error.max} caratteri.`;
    case "too_long": {
      const label = COPY_FIELDS.find((f) => f.key === error.key)?.label ?? error.key;
      return `"${label}" supera ${error.max} caratteri.`;
    }
    case "filler_too_long":
      return `La frase pronta alla riga ${error.line} supera ${error.max} caratteri.`;
    case "filler_too_many":
      return `Al massimo ${error.max} frasi pronte.`;
    case "closing_too_long":
      return `La frase finale supera ${error.max} caratteri.`;
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  const body = await readJsonBody(request, serverConfig.security.maxAdminBodyBytes);
  if (!body.ok) return jsonError(body.status, body.message);

  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return jsonError(400, "Richiesta non valida.");

  try {
    const auth = await requireEvent(request);
    if ("response" in auth) return auth.response;
    const { event } = auth;
    const data = parsed.data;

    switch (data.action) {
      case "set-mode":
        await setModerationMode(event, data.mode);
        return jsonOk({ ok: true });
      case "set-closing-phrase": {
        const result = await setClosingPhrase(event, data.phrase);
        if (!result.ok) {
          return jsonError(
            400,
            `La frase supera ${serverConfig.limits.closingPhraseMaxLength} caratteri.`,
          );
        }
        return jsonOk({ ok: true });
      }
      case "set-texts": {
        const result = await setEventTexts(event, {
          name: data.name,
          copy: data.copy,
          fillerPhrases: data.fillerPhrases,
          closingPhrase: data.closingPhrase,
        });
        if (!result.ok) return jsonError(400, textsErrorMessage(result));
        // La pagina pubblica e' in cache (ISR): senza questo i telefoni
        // vedrebbero i testi vecchi fino alla rigenerazione periodica.
        revalidatePath(`/e/${event.slug}`);
        return jsonOk({ ok: true });
      }
      case "clear":
        await clearDisplay(event);
        return jsonOk({ ok: true });
      case "purge":
        await purgeMessages(event);
        return jsonOk({ ok: true });
      case "add-synthetic": {
        const { added, available } = await addSyntheticMessages(
          event,
          serverConfig.moderation.syntheticBatchSize,
        );
        return jsonOk({ ok: true, added, available });
      }
      case "end-event":
        await closeEvent(event);
        return jsonOk({ ok: true });
      case "reopen-event":
        await reopenEvent(event);
        return jsonOk({ ok: true });
    }
  } catch (error) {
    console.error("[api/admin/control]", error);
    return jsonError(500, "Operazione non riuscita.");
  }
}
