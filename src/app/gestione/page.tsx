import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { GestioneConsole } from "@/components/admin/GestioneConsole";
import { GESTIONE_COOKIE, gestioneTokenValid } from "@/lib/http/gestione";

export const metadata = { title: "Gestione account", robots: { index: false, follow: false } };

/**
 * Area di gestione: crea gli account delle serate, genera inviti, reimposta
 * password, sospende. Protetta da `ADMIN_PASSWORD`, non da un account.
 */
export default async function GestionePage() {
  if (!gestioneTokenValid((await cookies()).get(GESTIONE_COOKIE)?.value)) redirect("/gestione/login");

  return (
    <main className="mx-auto w-full max-w-lg px-4 py-6">
      <GestioneConsole />
    </main>
  );
}
