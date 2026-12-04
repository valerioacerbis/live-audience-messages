/**
 * Gestione degli account da riga di comando.
 *
 * Su quale database lavora:
 *   - senza `--prod`: quello indicato da `.env.local` (in sviluppo, il file
 *     locale del driver `memory`);
 *   - con `--prod`: la produzione, con le chiavi Supabase di `.env.produzione`
 *     (in .gitignore). Quelle chiavi vincono su `.env.local`, cosi' il locale
 *     resta isolato e la produzione si tocca solo chiedendolo esplicitamente.
 *
 *   npm run accounts -- list
 *   npm run accounts -- create --user <nome> --password <password>
 *   npm run accounts -- invite [--url https://dominio]
 *   npm run accounts -- reset-password --user <nome> --password <nuova>
 *   npm run accounts -- disable --user <nome>
 *   npm run accounts -- enable --user <nome>
 *   npm run accounts -- assign-event --slug <slug> --user <nome>
 *
 * Di solito non servono: account, inviti, password e sospensioni si gestiscono
 * dall'area /gestione (password ADMIN_PASSWORD). Questi comandi restano come
 * riserva, per esempio se la variabile non e' impostata.
 *
 * Gira con la condizione `react-server` (vedi package.json): e' quella che
 * rende innocuo `import "server-only"` fuori da Next, cosi' lo script usa
 * esattamente il codice del server invece di una sua copia.
 */

import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { loadEnvConfig } from "@next/env";

const ROOT = resolve(import.meta.dirname, "..");
const PROD_ENV_FILE = resolve(ROOT, ".env.produzione");
const PROD_URL = "https://live-audience-messages.vercel.app";
const prod = process.argv.includes("--prod");

if (prod) {
  if (!existsSync(PROD_ENV_FILE)) {
    console.error(
      "Manca il file .env.produzione con le chiavi Supabase di produzione.\n" +
        "Crealo nella cartella del progetto con queste righe (valori da Supabase > Project Settings > API):\n\n" +
        "  DB_DRIVER=supabase\n  NEXT_PUBLIC_SUPABASE_URL=https://xxxxx.supabase.co\n" +
        "  NEXT_PUBLIC_SUPABASE_ANON_KEY=...\n  SUPABASE_SERVICE_ROLE_KEY=...\n",
    );
    process.exit(1);
  }
  // Caricato prima di `.env.local`: loadEnvConfig non sovrascrive variabili
  // gia' presenti, quindi le chiavi di produzione vincono.
  process.loadEnvFile(PROD_ENV_FILE);
}
loadEnvConfig(ROOT, true, { info: () => {}, error: console.error });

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

  if (prod && serverConfig.db.driver !== "supabase") {
    console.error("Con --prod .env.produzione deve avere DB_DRIVER=supabase.");
    process.exit(1);
  }
  const where =
    serverConfig.db.driver === "supabase"
      ? `Supabase ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://?").host}${prod ? "  <- PRODUZIONE" : ""}`
      : "locale (file .data/)";
  console.log(`Database: ${where}\n`);

  switch (command) {
    case "list": {
      const { getRepository } = await import("../src/lib/db");
      const rows = await getRepository().listUsers();
      if (rows.length === 0) console.log("Nessun account.");
      for (const { user, event } of rows) {
        const state = user.disabledAt ? " (sospeso)" : "";
        console.log(`  ${user.username.padEnd(24)} ${event ? event.name : "senza evento"}${state}`);
      }
      return;
    }
    case "create": {
      const result = await accounts.createAccount(required("user"), required("password"));
      if (!result.ok) {
        console.error(`Account non creato: ${result.error}`);
        process.exit(1);
      }
      console.log(`Account "${result.username}" creato. Entra su ${prod ? PROD_URL : "http://localhost:3000"}/admin/login`);
      return;
    }
    case "invite": {
      const code = await accounts.createInvite();
      const base = (arg("url") ?? (prod ? PROD_URL : "http://localhost:3000")).replace(/\/$/, "");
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
    default:
      console.error(
        "Comandi: list | create --user --password | invite | reset-password --user --password | disable --user | " +
          "enable --user | assign-event --slug --user\n" +
          "Aggiungi --prod per lavorare sulla produzione.",
      );
      process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
