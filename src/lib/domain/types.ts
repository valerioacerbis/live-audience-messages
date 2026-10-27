/** Modello dati condiviso. Nessuna dipendenza da React, Next o dal database. */

export type MessageStatus = "pending" | "approved" | "rejected";

/**
 * Come si comporta il sistema quando arriva un messaggio.
 * - `manual`   : tutto passa dall'operatore, nessun rilascio automatico.
 * - `assisted` : default. Con operatore presente si comporta come `manual`;
 *                se l'operatore sparisce, i messaggi puliti escono da soli.
 * - `auto`     : decide solo il filtro, l'operatore guarda e puo' intervenire.
 */
export type ModerationMode = "manual" | "assisted" | "auto";

/**
 * Esito del filtro automatico. Tre livelli, non due: il livello intermedio
 * e' quello che permette di non mostrare mai nulla di dubbio quando non
 * c'e' nessuno a controllare.
 */
export type FilterVerdict = "clean" | "suspect" | "blocked";

/**
 * `user` : scritto dal pubblico dal telefono.
 * `synthetic` : inserito dal moderatore con il pulsante "frasi pronte" per
 *               riempire la rotazione quando il pubblico scrive poco.
 */
export type MessageSource = "user" | "synthetic";

export type RejectReason =
  | "profanity"
  | "spam"
  | "operator"
  | "expired_unattended"
  | "removed";

export interface EventRecord {
  id: string;
  /** Pubblico: sta nell'URL del form (`/e/<slug>`) e quindi nel QR. */
  slug: string;
  name: string;
  /** Account proprietario. Un account ha al massimo un evento. */
  ownerId: string | null;
  /**
   * Segreta: apre `/display/<chiave>` e `/qr/<chiave>`. Distinta dallo slug
   * perche' lo slug finisce stampato sul QR, e chiunque lo inquadri non deve
   * poter aprire il display o il pannello di qualcun altro.
   */
  displayKey: string;
  /**
   * Testi pubblici cosi' come salvati, non validati: li risolve
   * `resolveEventCopy`, campo per campo, con i default al posto di cio' che
   * manca o non torna.
   */
  copy: unknown;
  status: "draft" | "live" | "ended";
  moderationMode: ModerationMode;
  /** Frase della schermata di chiusura. `null` = usa il default applicativo. */
  closingPhrase: string | null;
  /** Ultimo heartbeat da /admin: e' il segnale del dead-man switch. */
  operatorLastSeenAt: string | null;
  /** Panic button: nulla rilasciato prima di questo istante torna a schermo. */
  clearedAt: string | null;
  createdAt: string;
  endedAt: string | null;
}

/**
 * `admin`: gestisce il servizio (inviti, account). `organizer`: gestisce
 * solo il proprio evento. Valori in inglese, come nel database.
 */
export type UserRole = "admin" | "organizer";

export interface UserRecord {
  id: string;
  role: UserRole;
  /** Minuscolo, `[a-z0-9._-]`, da 3 a 32 caratteri. */
  username: string;
  /** `scrypt$...`: mai la password, mai un hash senza salt. */
  passwordHash: string;
  createdAt: string;
  /** Account sospeso: non entra piu', e le sue sessioni non valgono piu'. */
  disabledAt: string | null;
}

export interface MessageRecord {
  id: string;
  eventId: string;
  body: string;
  authorName: string | null;
  status: MessageStatus;
  filterVerdict: FilterVerdict;
  rejectReason: RejectReason | null;
  createdAt: string;
  /**
   * Istante in cui il messaggio e' diventato visibile al display.
   * E' questo (non `createdAt`) il campo su cui scorre il cursore del display:
   * un messaggio approvato dieci minuti dopo l'invio deve comunque arrivare
   * a schermo, e con un cursore su `createdAt` verrebbe saltato per sempre.
   */
  releasedAt: string | null;
  moderatedAt: string | null;
  moderatedBy: string | null;
  displayedAt: string | null;
  ipHash: string;
  sessionId: string;
  clientMsgId: string;
  source: MessageSource;
}

/** Proiezione sicura: l'unica forma che esce verso il browser. */
export interface PublicMessage {
  id: string;
  body: string;
  name: string | null;
  createdAt: string;
  releasedAt: string;
}

/** Vista per la coda di moderazione. Include il verdetto del filtro. */
export interface ModerationMessage {
  id: string;
  body: string;
  name: string | null;
  status: MessageStatus;
  filterVerdict: FilterVerdict;
  createdAt: string;
  source: MessageSource;
}

export function toPublicMessage(m: MessageRecord): PublicMessage {
  return {
    id: m.id,
    body: m.body,
    name: m.authorName,
    createdAt: m.createdAt,
    releasedAt: m.releasedAt ?? m.createdAt,
  };
}

export function toModerationMessage(m: MessageRecord): ModerationMessage {
  return {
    id: m.id,
    body: m.body,
    name: m.authorName,
    status: m.status,
    filterVerdict: m.filterVerdict,
    createdAt: m.createdAt,
    source: m.source,
  };
}
