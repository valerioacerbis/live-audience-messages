import { publicConfig } from "./config.public";

/** Config server-only. Non importare questo file da un componente client. */

function int(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) ? n : fallback;
}

function bool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw === "") return fallback;
  return raw === "true" || raw === "1";
}

export type DbDriver = "memory" | "supabase";

export const serverConfig = {
  ...publicConfig,

  db: {
    driver: (process.env.DB_DRIVER || "memory") as DbDriver,
    /** Dove il driver `memory` persiste su disco (solo dev). */
    memoryFile: process.env.MEMORY_DB_FILE || ".data/messages.json",
  },

  supabase: {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL || null,
    anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || null,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || null,
  },

  security: {
    /** Salt per l'hash degli IP. Mai loggare o salvare l'IP in chiaro. */
    ipHashSalt: process.env.IP_HASH_SALT || "dev-salt-change-me",
    /**
     * La password dell'area di gestione account (`/gestione`), e la chiave di
     * diagnostica di `/api/health?k=...`. Non e' la password di nessun
     * account. In produzione, sotto i 12 caratteri o col default qui sotto,
     * `/gestione` resta chiusa (vedi `http/gestione.ts`).
     */
    adminPassword: process.env.ADMIN_PASSWORD || "dev-admin-password",
    /** Corpo della richiesta oltre il quale si rifiuta subito, senza parsing. */
    maxBodyBytes: int(process.env.MAX_BODY_BYTES, 2048),
    /**
     * Lo stesso tetto per il pannello, che pero' salva tutti i testi
     * dell'evento in una volta, frasi pre-scritte comprese (fino a 200).
     * Solo account autenticati arrivano a leggerlo.
     */
    maxAdminBodyBytes: int(process.env.MAX_ADMIN_BODY_BYTES, 65_536),
  },

  accounts: {
    /**
     * Durata della sessione. Lunga apposta: chi modera entra nel pomeriggio
     * per il soundcheck e non deve trovarsi fuori a meta' serata, al buio,
     * a ridigitare una password dal telefono.
     */
    sessionTtlMs: int(process.env.SESSION_TTL_HOURS, 168) * 60 * 60 * 1000,
    passwordMinLength: int(process.env.PASSWORD_MIN_LENGTH, 10),
  },

  rateLimit: {
    /**
     * Interruttore unico. Acceso di default: e' la protezione anti-spam per
     * la serata vera, non deve essere possibile dimenticarsela spenta per
     * errore. Le singole finestre/soglie sotto restano configurabili come
     * prima, ma non contano nulla se questo e' `false`.
     */
    enabled: bool(process.env.RATE_LIMIT_ENABLED, true),
    session: {
      windowMs: int(process.env.RL_SESSION_WINDOW_MS, 30_000),
      max: int(process.env.RL_SESSION_MAX, 1),
    },
    /**
     * Tetto per indirizzo IP. Tarato su una platea di ~350 persone.
     *
     * Non e' un limite "per persona": dietro il NAT del locale, e dietro il
     * CGNAT degli operatori mobili, decine di spettatori diversi arrivano
     * dallo stesso IP. Vercel non pubblica record IPv6, quindi anche i
     * telefoni in IPv6 escono dal NAT64 dell'operatore: l'IP resta condiviso.
     * Un valore basso non limita chi spamma, spegne interi gruppi di
     * spettatori che non hanno ancora scritto niente.
     *
     * 500 sta ben sopra qualunque grappolo reale (l'intera platea che scrive
     * una volta sono 350) e resta un tetto contro un flood da sorgente unica.
     * `0` lo disattiva del tutto: e' la leva da tirare la sera stessa se
     * comparissero 429 di ambito `ip`.
     */
    ip: {
      windowMs: int(process.env.RL_IP_WINDOW_MS, 600_000),
      max: int(process.env.RL_IP_MAX, 500),
    },
    /**
     * Circuit breaker: protegge il DB da un flood, non il singolo utente.
     *
     * Il tetto legittimo con 350 persone e' ~700/minuto (il limite di
     * sessione consente 2 messaggi al minuto a testa). 1000 e' il primo
     * valore che lascia margine sopra il traffico vero: sotto, il breaker
     * scatterebbe contro il pubblico invece che contro un attacco.
     */
    global: {
      windowMs: int(process.env.RL_GLOBAL_WINDOW_MS, 60_000),
      max: int(process.env.RL_GLOBAL_MAX, 1000),
    },
  },

  moderation: {
    /** Nessun heartbeat da /admin per questo tempo => modalita' non presidiata. */
    operatorTimeoutMs: int(process.env.OPERATOR_TIMEOUT_MS, 60_000),
    /** In assistita, un messaggio `clean` rimasto in coda esce da solo dopo questo ritardo,
     *  indipendentemente dalla presenza dell'operatore (una scheda aperta ma non guardata
     *  non deve bloccare il rilascio). */
    autoReleaseDelayMs: int(process.env.AUTO_RELEASE_DELAY_MS, 60_000),
    /** Finestra per fermare un messaggio gia' approvato prima che vada a schermo. */
    displayDelayMs: int(process.env.DISPLAY_DELAY_MS, 8000),
    /** Quante frasi pre-scritte aggiunge un click sul pulsante "frasi pronte". */
    syntheticBatchSize: int(process.env.SYNTHETIC_BATCH_SIZE, 10),
    /** Quanti messaggi approvati/bloccati mostra al massimo la pagina di revisione. */
    reviewListLimit: int(process.env.REVIEW_LIST_LIMIT, 200),
  },

  turnstileServer: {
    secretKey: process.env.TURNSTILE_SECRET_KEY || null,
    /** Se Cloudflare non risponde, si passa oltre invece di bloccare il pubblico. */
    failOpen: bool(process.env.TURNSTILE_FAIL_OPEN, true),
  },
} as const;

export type ServerConfig = typeof serverConfig;
