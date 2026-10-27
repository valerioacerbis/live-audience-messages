import { notFound } from "next/navigation";

import { AccountsConsole } from "@/components/admin/AccountsConsole";
import { isAdmin } from "@/lib/service/accounts";
import { requireAccount } from "../authGate";

/**
 * Gestione degli account. Per un organizer la pagina non esiste (404): non
 * deve nemmeno sapere che c'e'. Il controllo vero sta comunque nella route
 * `/api/admin/accounts`, che verifica il ruolo a ogni richiesta.
 */
export default async function AdminAccountsPage() {
  const { user } = await requireAccount();
  if (!isAdmin(user)) notFound();

  return (
    <main className="mx-auto w-full max-w-lg px-4 py-6">
      <AccountsConsole currentUserId={user.id} />
    </main>
  );
}
