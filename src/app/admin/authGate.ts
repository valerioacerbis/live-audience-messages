import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { SESSION_COOKIE } from "@/lib/http/request";
import { getAccount, type Account } from "@/lib/service/accounts";
import type { EventRecord } from "@/lib/domain/types";

/**
 * Verifica il cookie di sessione condiviso da ogni pagina sotto /admin.
 *
 * Il cookie httpOnly viene impostato da `/api/admin/session` (accesso) o da
 * `/api/admin/signup` (registrazione su invito). Al client non arriva nulla:
 * le fetch della console viaggiano col cookie da sole.
 */
export async function requireAccount(): Promise<Account> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const account = await getAccount(token);
  if (!account) redirect("/admin/login");
  return account;
}

/** Come `requireAccount`, ma chi non ha ancora un evento va a crearlo. */
export async function requireAccountWithEvent(): Promise<Account & { event: EventRecord }> {
  const account = await requireAccount();
  if (!account.event) redirect("/admin");
  return { ...account, event: account.event };
}
