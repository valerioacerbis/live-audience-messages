import type {
  EventRecord,
  FilterVerdict,
  MessageRecord,
  MessageSource,
  MessageStatus,
  ModerationMode,
  RejectReason,
  UserRecord,
  UserRole,
} from "../domain/types";

/**
 * Contratto del data layer.
 *
 * Esiste in due implementazioni: `memory` (file JSON, zero servizi esterni) e
 * `supabase` (Postgres). Non e' un'astrazione di comodo: e' cio' che permette
 * di sviluppare e provare tutto senza account, ed e' la stessa leva che
 * servirebbe per il piano di riserva offline se al locale non ci fosse rete.
 */

export interface NewMessage {
  eventId: string;
  body: string;
  authorName: string | null;
  status: MessageStatus;
  filterVerdict: FilterVerdict;
  rejectReason: RejectReason | null;
  releasedAt: string | null;
  moderatedBy: string | null;
  ipHash: string;
  sessionId: string;
  clientMsgId: string;
  source: MessageSource;
}

export interface RateLimitQuery {
  eventId: string;
  sinceIso: string;
  ipHash?: string;
  sessionId?: string;
}

export type ModerationAction = "approve" | "reject" | "remove";

export interface NewEvent {
  slug: string;
  name: string;
  ownerId: string;
  displayKey: string;
  moderationMode: ModerationMode;
}

export type CreateEventResult =
  | { ok: true; event: EventRecord }
  /** L'account ha gia' un evento (doppio tap), o lo slug casuale era preso. */
  | { ok: false; reason: "owner_has_event" | "slug_taken" };

export type RedeemInviteResult =
  | { ok: true; user: UserRecord }
  | { ok: false; reason: "invalid_invite" | "username_taken" };

export interface Repository {
  /** Una query vera e leggerissima: per `/api/health` e il cron di warm-up. */
  ping(): Promise<void>;

  /* --- account --- */
  getUserByUsername(username: string): Promise<UserRecord | null>;
  /** Consuma l'invito e crea l'account insieme, o nessuno dei due. */
  redeemInvite(args: {
    codeHash: string;
    username: string;
    passwordHash: string;
  }): Promise<RedeemInviteResult>;
  createInvite(codeHash: string): Promise<void>;
  setPasswordHash(userId: string, passwordHash: string): Promise<void>;
  setUserRole(userId: string, role: UserRole): Promise<void>;
  getUserById(userId: string): Promise<UserRecord | null>;
  /** Tutti gli account, con il nome e lo slug del loro evento se ne hanno uno. */
  listUsers(): Promise<Array<{ user: UserRecord; event: { name: string; slug: string } | null }>>;
  /** `null` riattiva l'account. */
  setUserDisabled(userId: string, at: string | null): Promise<void>;

  /* --- sessioni --- */
  createSession(args: { tokenHash: string; userId: string; expiresAt: string }): Promise<void>;
  /** L'utente della sessione, solo se non scaduta e l'account non e' sospeso. */
  getSessionUser(tokenHash: string, now: string): Promise<UserRecord | null>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteUserSessions(userId: string): Promise<void>;

  /* --- eventi --- */
  /** Per slug pubblico: e' cosi' che il form del pubblico trova il suo evento. */
  getEvent(slug: string): Promise<EventRecord | null>;
  getEventByDisplayKey(displayKey: string): Promise<EventRecord | null>;
  getEventByOwner(ownerId: string): Promise<EventRecord | null>;
  createEvent(input: NewEvent): Promise<CreateEventResult>;
  setEventOwner(eventId: string, ownerId: string): Promise<void>;
  /** Nome e testi pubblici, salvati insieme dal form di /admin/settings. */
  setEventTexts(eventId: string, args: { name: string; copy: unknown }): Promise<void>;
  setModerationMode(eventId: string, mode: ModerationMode): Promise<void>;
  /** `null` riporta la frase di chiusura al default applicativo. */
  setClosingPhrase(eventId: string, phrase: string | null): Promise<void>;
  /** Panic button: da questo istante in poi nulla di precedente torna a schermo. */
  clearDisplay(eventId: string, at: string): Promise<void>;
  /** Chiusura della serata: mostra la schermata finale al posto della rotazione. */
  endEvent(eventId: string, at: string): Promise<void>;
  /** Riapre una serata chiusa per errore o per test: non tocca i messaggi. */
  reopenEvent(eventId: string): Promise<void>;

  /* --- presenza operatore (dead-man switch) --- */
  touchOperator(eventId: string, at: string): Promise<void>;
  getOperatorLastSeen(eventId: string): Promise<string | null>;

  /* --- messaggi --- */
  /**
   * Inserisce, oppure restituisce quello gia' presente con lo stesso
   * `clientMsgId`. E' l'idempotenza che evita il doppione a schermo quando
   * la risposta si perde e l'utente ritocca INVIA.
   */
  insertMessage(input: NewMessage): Promise<{ message: MessageRecord; created: boolean }>;

  /**
   * Cercato PRIMA del rate limit: un rinvio dello stesso messaggio non e' un
   * nuovo messaggio, e su una rete che perde le risposte e' il caso piu'
   * frequente di tutti.
   */
  findByClientMsgId(eventId: string, clientMsgId: string): Promise<MessageRecord | null>;

  /** Messaggi visibili al display, in ordine di rilascio. */
  listReleased(args: {
    eventId: string;
    since: string | null;
    limit: number;
    now: string;
  }): Promise<MessageRecord[]>;

  listByStatus(eventId: string, status: MessageStatus, limit: number): Promise<MessageRecord[]>;

  /** Corpi gia' usati per una fonte, per non ripescare la stessa frase due volte. */
  listBodiesBySource(eventId: string, source: MessageSource): Promise<string[]>;

  /**
   * Solo dentro `eventId`: l'id del messaggio arriva dal browser, e senza
   * questo vincolo un account potrebbe moderare i messaggi di un altro.
   */
  moderate(args: {
    eventId: string;
    id: string;
    action: ModerationAction;
    by: string;
    at: string;
    releasedAt: string | null;
  }): Promise<MessageRecord | null>;

  markDisplayed(eventId: string, ids: readonly string[], at: string): Promise<void>;

  countRecent(query: RateLimitQuery): Promise<number>;

  /** Sweeper: rilascia i pending puliti rimasti senza una decisione umana. */
  releaseAbandoned(args: {
    eventId: string;
    mode: ModerationMode;
    now: number;
  }): Promise<MessageRecord[]>;

  stats(eventId: string): Promise<{
    total: number;
    approved: number;
    pending: number;
    rejected: number;
  }>;

  /**
   * Quanti messaggi sono davvero eleggibili per il display ora: stesso
   * filtro di `listReleased` (approvati, maturati, non prima del panic
   * button), ma come conteggio. E' la metrica "quanti stanno ruotando ora",
   * diversa da `stats().approved` che e' cumulativo e ignora il panic button.
   */
  countRotating(eventId: string, clearedAt: string | null, now: string): Promise<number>;

  /** Solo test/dev: cancella tutti i messaggi dell'evento. Ritorna quanti. */
  deleteAllMessages(eventId: string): Promise<number>;
}
