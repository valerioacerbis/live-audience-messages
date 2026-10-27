/**
 * Gestione degli account da riga di comando. Lavora sul database indicato
 * da `.env.local` (`DB_DRIVER`): con `supabase` tocca quello vero.
 *
 *   npm run accounts -- invite [--url https://dominio]
 *   npm run accounts -- reset-password --user <nome> --password <nuova>
 *   npm run accounts -- disable --user <nome>
 *   npm run accounts -- enable --user <nome>
 *   npm run accounts -- assign-event --slug <slug> --user <nome>
 *   npm run accounts -- make-admin --user <nome>
 *   npm run accounts -- make-organizer --user <nome>
 *
 * Una volta nominato un admin, inviti, password e sospensioni si gestiscono
 * anche da /admin/accounts: questi comandi restano come riserva.
 *
 * Gira con la condizione `react-server` (vedi package.json): e' quella che
 * rende innocuo `import "server-only"` fuori da Next, cosi' lo script usa
 * esattamente il codice del server invece di una sua copia.
 */

import { resolve } from "node:path";

import { loadEnvConfig } from "@next/env";

loadEnvConfig(resolve(import.meta.dirname, ".."), true, { info: () => {}, error: console.error });

function arg(flag: string): string | undefined {
  const index = process.argv.indexOf(`--${flag}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function required(flag: string): string {
  const value = arg(flag);
  if (!value) {
    console.error(`Manca --${flag}`);
    process.exit(1);
  }
  return value;
}

async function main(): Promise<void> {
  // Import dinamici: la config va letta DOPO aver caricato `.env.local`.
  const accounts = await import("../src/lib/service/accounts");
  const { serverConfig } = await import("../src/lib/config");
  const command = process.argv[2];

  console.log(`Database: ${serverConfig.db.driver}\n`);

  switch (command) {
    case "invite": {
      const code = await accounts.createInvite();
      const base = (arg("url") ?? "http://localhost:3000").replace(/\/$/, "");
      console.log("Invito creato. Vale per un solo account. Manda questo link:\n");
      console.log(`  ${base}/admin/signup?invito=${code}\n`);
      console.log("Il codice non viene salvato in chiaro: se lo perdi, creane un altro.");
      return;
    }
    case "reset-password":
      await accounts.resetPassword(required("user"), required("password"));
      console.log("Password cambiata. Le sessioni aperte di quell'account sono chiuse.");
      return;
    case "disable":
      await accounts.setAccountDisabled(required("user"), true);
      console.log("Account sospeso: non entra piu', le sue sessioni sono chiuse.");
      return;
    case "enable":
      await accounts.setAccountDisabled(required("user"), false);
      console.log("Account riattivato.");
      return;
    case "assign-event":
      await accounts.assignEvent(required("slug"), required("user"));
      console.log("Evento assegnato.");
      return;
    case "make-admin":
      await accounts.setRole(required("user"), "admin");
      console.log("Ora e' admin: in /admin vede la voce \"Account\".");
      return;
    case "make-organizer":
      await accounts.setRole(required("user"), "organizer");
      console.log("Ora e' organizer.");
      return;
    default:
      console.error(
        "Comandi: invite | reset-password --user --password | disable --user | " +
          "enable --user | assign-event --slug --user | make-admin --user | make-organizer --user",
      );
      process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
