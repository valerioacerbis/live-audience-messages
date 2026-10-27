/**
 * Configurazione visibile al browser.
 *
 * IMPORTANTE: ogni `process.env.NEXT_PUBLIC_*` deve essere referenziato
 * LETTERALMENTE, altrimenti il bundler non riesce a sostituirlo a build time
 * e nel browser arriva `undefined`. Niente accessi dinamici qui dentro.
 */

function int(raw: string | undefined, fallback: number): number {
  const n = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(n) ? n : fallback;
}

function bool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw === "") return fallback;
  return raw === "true" || raw === "1";
}

export type RealtimeDriver = "polling" | "supabase";

export const publicConfig = {
  event: {
    /**
     * Frase dell'animazione di chiusura quando l'evento non ne ha una sua.
     * Ogni account la cambia da /admin/settings: questa e' solo il default.
     */
    closingPhrase: process.env.NEXT_PUBLIC_CLOSING_PHRASE || "Grazie a tutti",
  },

  limits: {
    /** Lunghezza massima del messaggio, in *grafemi* (un'emoji = 1). */
    messageMaxLength: int(process.env.NEXT_PUBLIC_MESSAGE_MAX_LENGTH, 80),
    nameMaxLength: int(process.env.NEXT_PUBLIC_NAME_MAX_LENGTH, 24),
    /**
     * La frase di chiusura sta da sola al centro dello schermo, non in coda
     * a un messaggio: deve restare leggibile da lontano su una riga o due,
     * non un paragrafo. In grafemi, come gli altri limiti di testo.
     */
    closingPhraseMaxLength: int(process.env.NEXT_PUBLIC_CLOSING_PHRASE_MAX_LENGTH, 60),
  },

  realtime: {
    driver: (process.env.NEXT_PUBLIC_REALTIME_DRIVER || "polling") as RealtimeDriver,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || null,
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || null,
    /** Polling normale quando il canale realtime e' vivo (rete di riserva). */
    pollIntervalMs: int(process.env.NEXT_PUBLIC_POLL_INTERVAL_MS, 2000),
    /** Backoff massimo del polling su rete instabile (tethering 4G). */
    pollMaxIntervalMs: int(process.env.NEXT_PUBLIC_POLL_MAX_INTERVAL_MS, 8000),
    /** Nessun segnale ne' heartbeat per questo tempo => si passa a polling. */
    staleAfterMs: int(process.env.NEXT_PUBLIC_REALTIME_STALE_MS, 5000),
    /** I segnali ravvicinati vengono raggruppati in una sola fetch. */
    signalDebounceMs: int(process.env.NEXT_PUBLIC_SIGNAL_DEBOUNCE_MS, 150),
    /**
     * Tetto di attesa per una richiesta del feed.
     *
     * Senza, una `fetch` appesa su un wifi che sta morendo tiene occupato il
     * lock di sincronizzazione a tempo indefinito: lo schermo continua a far
     * ruotare quello che ha gia', ma i messaggi nuovi smettono di arrivare e
     * nessun timer riesce a rimediare. Con il tetto il tentativo fallisce,
     * entra nel conteggio dei fallimenti e riparte col backoff.
     */
    fetchTimeoutMs: int(process.env.NEXT_PUBLIC_FETCH_TIMEOUT_MS, 8000),
  },

  display: {
    enterMs: int(process.env.NEXT_PUBLIC_DISPLAY_ENTER_MS, 500),
    exitMs: int(process.env.NEXT_PUBLIC_DISPLAY_EXIT_MS, 400),
    /**
     * Tempo a schermo = base + perChar * caratteri, tra min e max (vedi
     * `holdDurationMs`). Tarati sulla lettura da lontano, non su un brano:
     * una frase di 60 caratteri resta ~8s, una di 80 ~9s, il tempo di
     * leggerla due volte dopo che le lettere sono entrate.
     */
    holdBaseMs: int(process.env.NEXT_PUBLIC_DISPLAY_HOLD_BASE_MS, 4500),
    holdPerCharMs: int(process.env.NEXT_PUBLIC_DISPLAY_HOLD_PER_CHAR_MS, 60),
    holdMinMs: int(process.env.NEXT_PUBLIC_DISPLAY_HOLD_MIN_MS, 5000),
    holdMaxMs: int(process.env.NEXT_PUBLIC_DISPLAY_HOLD_MAX_MS, 14000),
    /**
     * Lunghezza tipica di un messaggio, in caratteri: solo per le stime
     * mostrate in moderazione (quanto dura un giro della rotazione).
     */
    typicalMessageLength: int(process.env.NEXT_PUBLIC_DISPLAY_TYPICAL_LENGTH, 60),
    /** Tetto di sicurezza della coda in memoria. */
    maxQueueLength: int(process.env.NEXT_PUBLIC_DISPLAY_MAX_QUEUE, 500),
    /**
     * Tasto che su `/display` passa alla modalita' demo e ritorno (maiuscole
     * o minuscole indifferenti, mai con Cmd/Ctrl/Alt). Da tastiera e non da
     * un'icona: sul display il puntatore e' nascosto.
     */
    demoToggleKey: process.env.NEXT_PUBLIC_DISPLAY_DEMO_KEY || "x",
    /**
     * Tasto che su `/display` manda in onda la schermata di chiusura e, alla
     * seconda pressione, torna alla rotazione. Vale solo per quello schermo:
     * non chiude la serata sul server (quello resta in `/admin/settings`).
     * Default lo spazio, il tasto piu' facile da trovare al buio.
     */
    closingToggleKey: process.env.NEXT_PUBLIC_DISPLAY_CLOSING_KEY || " ",
    /**
     * Ogni quanto la schermata "Entra in scena" rilegge quante frasi sono
     * pronte a girare. Solo prima del click: dopo comanda il motore.
     */
    gateRefreshMs: int(process.env.NEXT_PUBLIC_DISPLAY_GATE_REFRESH_MS, 5000),
  },

  moderation: {
    /**
     * Sotto questa soglia la moderazione avvisa che le frasi si ripetono di
     * continuo (con 8 frasi tipiche la stessa torna dopo poco piu' di un
     * minuto) e propone le frasi pronte. Vale per qualunque spettacolo.
     */
    lowRotationThreshold: int(process.env.NEXT_PUBLIC_LOW_ROTATION_THRESHOLD, 8),
  },

  turnstile: {
    siteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null,
    enabled: bool(process.env.NEXT_PUBLIC_TURNSTILE_ENABLED, false),
  },

  /** Tempo minimo tra apertura form e invio: sotto questa soglia e' un bot. */
  minSubmitMs: int(process.env.NEXT_PUBLIC_MIN_SUBMIT_MS, 1500),

  /**
   * Tetto di attesa per l'invio dal telefono.
   *
   * Su una cella satura da centinaia di persone una richiesta puo' restare
   * appesa per un minuto: chi ha scritto vede solo il pulsante che gira e non
   * ha modo di riprovare. Meglio dichiararla persa e mostrare l'errore — il
   * rinvio e' idempotente (`clientMsgId` non cambia), quindi se il messaggio
   * era arrivato lo stesso non compare due volte a schermo.
   *
   * 20 s e non 12: a 350 spettatori simulati la coda lenta arriva a ~13 s
   * (Blocco F di NEXT_STEPS.md). Con 12 s qualcuno vedeva l'errore per un
   * messaggio che in realta' era stato salvato.
   */
  submitTimeoutMs: int(process.env.NEXT_PUBLIC_SUBMIT_TIMEOUT_MS, 20_000),
} as const;

export type PublicConfig = typeof publicConfig;
