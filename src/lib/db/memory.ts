import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

import { serverConfig } from "../config";
import { shouldAutoRelease } from "../domain/policy";
import type { EventRecord, MessageRecord, MessageStatus, UserRecord } from "../domain/types";
import type { NewMessage, RateLimitQuery, Repository } from "./types";

/**
 * Driver di sviluppo: tutto in memoria, persistito su un file JSON.
 *
 * Serve a far girare l'applicazione completa senza alcun account e senza
 * Docker. Non e' pensato per la produzione su serverless — ogni istanza di
 * funzione avrebbe la propria copia — e infatti `index.ts` lo rifiuta la'.
 * Su una macchina singola invece funziona benissimo, ed e' la base del piano
 * di riserva offline se al locale non ci fosse rete.
 */

interface SessionRow {
  tokenHash: string;
  userId: string;
  expiresAt: string;
}

interface InviteRow {
  codeHash: string;
  usedAt: string | null;
  usedBy: string | null;
}

interface Snapshot {
  events: EventRecord[];
  messages: MessageRecord[];
  users: UserRecord[];
  sessions: SessionRow[];
  invites: InviteRow[];
}

function empty(): Snapshot {
  return { events: [], messages: [], users: [], sessions: [], invites: [] };
}

/**
 * Stato del processo, appeso a `globalThis` e non a variabili del modulo.
 *
 * Next carica questo modulo piu' volte nello stesso processo: una copia per
 * le pagine (Server Components), una per le route API. Con lo stato nel
 * modulo ognuna avrebbe la sua istantanea del file, e una pagina non
 * vedrebbe l'evento appena creato da una route. `globalThis` e' uno solo.
 */
interface MemoryState {
  snapshot: Snapshot | null;
  /** Le scritture sono serializzate: niente race sul file. */
  writeChain: Promise<void>;
}

const state: MemoryState = ((globalThis as { __lamMemoryDb?: MemoryState }).__lamMemoryDb ??= {
  snapshot: null,
  writeChain: Promise.resolve(),
});

async function load(): Promise<Snapshot> {
  if (state.snapshot) return state.snapshot;
  try {
    const raw = await readFile(serverConfig.db.memoryFile, "utf8");
    const parsed = JSON.parse(raw) as Partial<Snapshot>;
    state.snapshot = {
      // Un file scritto prima degli account non ha questi campi: gli eventi
      // ricevono una chiave del display e testi vuoti invece di rompersi.
      events: (parsed.events ?? []).map((e) => ({
        ...e,
        ownerId: e.ownerId ?? null,
        displayKey: e.displayKey ?? randomUUID().replaceAll("-", ""),
        copy: e.copy ?? {},
      })),
      messages: parsed.messages ?? [],
      users: (parsed.users ?? []).map((u) => ({ ...u, role: u.role ?? "organizer" })),
      sessions: parsed.sessions ?? [],
      invites: parsed.invites ?? [],
    };
  } catch {
    state.snapshot = empty();
  }
  return state.snapshot;
}

function persist(): Promise<void> {
  state.writeChain = state.writeChain.then(async () => {
    const snapshot = state.snapshot;
    if (!snapshot) return;
    const path = serverConfig.db.memoryFile;
    await mkdir(dirname(path), { recursive: true });
    // Scrittura atomica: un crash a meta' non lascia un JSON troncato.
    const tmp = `${path}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(snapshot, null, 2), "utf8");
    await rename(tmp, path);
  });
  return state.writeChain;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function createMemoryRepository(): Repository {
  return {
    async ping() {
      await load();
    },

    async getUserByUsername(username) {
      const db = await load();
      return clone(db.users.find((u) => u.username === username) ?? null);
    },

    async redeemInvite({ codeHash, username, passwordHash }) {
      const db = await load();
      const invite = db.invites.find((i) => i.codeHash === codeHash && !i.usedAt);
      if (!invite) return { ok: false, reason: "invalid_invite" };
      if (db.users.some((u) => u.username === username)) {
        return { ok: false, reason: "username_taken" };
      }

      const user: UserRecord = {
        id: randomUUID(),
        role: "organizer",
        username,
        passwordHash,
        createdAt: new Date().toISOString(),
        disabledAt: null,
      };
      db.users.push(user);
      invite.usedAt = user.createdAt;
      invite.usedBy = user.id;
      await persist();
      return { ok: true, user: clone(user) };
    },

    async createInvite(codeHash) {
      const db = await load();
      db.invites.push({ codeHash, usedAt: null, usedBy: null });
      await persist();
    },

    async setPasswordHash(userId, passwordHash) {
      const db = await load();
      const user = db.users.find((u) => u.id === userId);
      if (user) {
        user.passwordHash = passwordHash;
        await persist();
      }
    },

    async setUserRole(userId, role) {
      const db = await load();
      const user = db.users.find((u) => u.id === userId);
      if (user) {
        user.role = role;
        await persist();
      }
    },

    async getUserById(userId) {
      const db = await load();
      return clone(db.users.find((u) => u.id === userId) ?? null);
    },

    async listUsers() {
      const db = await load();
      return db.users
        .slice()
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((user) => {
          const event = db.events.find((e) => e.ownerId === user.id);
          return {
            user: clone(user),
            event: event ? { name: event.name, slug: event.slug } : null,
          };
        });
    },

    async setUserDisabled(userId, at) {
      const db = await load();
      const user = db.users.find((u) => u.id === userId);
      if (user) {
        user.disabledAt = at;
        await persist();
      }
    },

    async createSession({ tokenHash, userId, expiresAt }) {
      const db = await load();
      db.sessions.push({ tokenHash, userId, expiresAt });
      await persist();
    },

    async getSessionUser(tokenHash, now) {
      const db = await load();
      const session = db.sessions.find((s) => s.tokenHash === tokenHash);
      if (!session || session.expiresAt <= now) return null;
      const user = db.users.find((u) => u.id === session.userId);
      if (!user || user.disabledAt) return null;
      return clone(user);
    },

    async deleteSession(tokenHash) {
      const db = await load();
      db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
      await persist();
    },

    async deleteUserSessions(userId) {
      const db = await load();
      db.sessions = db.sessions.filter((s) => s.userId !== userId);
      await persist();
    },

    async getEvent(slug) {
      const db = await load();
      return clone(db.events.find((e) => e.slug === slug) ?? null);
    },

    async getEventByDisplayKey(displayKey) {
      const db = await load();
      return clone(db.events.find((e) => e.displayKey === displayKey) ?? null);
    },

    async getEventByOwner(ownerId) {
      const db = await load();
      return clone(db.events.find((e) => e.ownerId === ownerId) ?? null);
    },

    async createEvent(input) {
      const db = await load();
      if (db.events.some((e) => e.ownerId === input.ownerId)) {
        return { ok: false, reason: "owner_has_event" };
      }
      if (db.events.some((e) => e.slug === input.slug)) {
        return { ok: false, reason: "slug_taken" };
      }

      const event: EventRecord = {
        id: randomUUID(),
        slug: input.slug,
        name: input.name,
        ownerId: input.ownerId,
        displayKey: input.displayKey,
        copy: {},
        status: "live",
        moderationMode: input.moderationMode,
        closingPhrase: null,
        operatorLastSeenAt: null,
        clearedAt: null,
        createdAt: new Date().toISOString(),
        endedAt: null,
      };
      db.events.push(event);
      await persist();
      return { ok: true, event: clone(event) };
    },

    async setEventOwner(eventId, ownerId) {
      const db = await load();
      const event = db.events.find((e) => e.id === eventId);
      if (event) {
        event.ownerId = ownerId;
        await persist();
      }
    },

    async setEventTexts(eventId, { name, copy }) {
      const db = await load();
      const event = db.events.find((e) => e.id === eventId);
      if (event) {
        event.name = name;
        event.copy = structuredClone(copy);
        await persist();
      }
    },

    async setModerationMode(eventId, mode) {
      const db = await load();
      const event = db.events.find((e) => e.id === eventId);
      if (event) {
        event.moderationMode = mode;
        await persist();
      }
    },

    async setClosingPhrase(eventId, phrase) {
      const db = await load();
      const event = db.events.find((e) => e.id === eventId);
      if (event) {
        event.closingPhrase = phrase;
        await persist();
      }
    },

    async clearDisplay(eventId, at) {
      const db = await load();
      const event = db.events.find((e) => e.id === eventId);
      if (event) {
        event.clearedAt = at;
        await persist();
      }
    },

    async endEvent(eventId, at) {
      const db = await load();
      const event = db.events.find((e) => e.id === eventId);
      if (event) {
        event.status = "ended";
        event.endedAt = at;
        await persist();
      }
    },

    async reopenEvent(eventId) {
      const db = await load();
      const event = db.events.find((e) => e.id === eventId);
      if (event) {
        event.status = "live";
        event.endedAt = null;
        await persist();
      }
    },

    async touchOperator(eventId, at) {
      const db = await load();
      const event = db.events.find((e) => e.id === eventId);
      if (event) {
        event.operatorLastSeenAt = at;
        await persist();
      }
    },

    async getOperatorLastSeen(eventId) {
      const db = await load();
      return db.events.find((e) => e.id === eventId)?.operatorLastSeenAt ?? null;
    },

    async insertMessage(input: NewMessage) {
      const db = await load();
      const existing = db.messages.find(
        (m) => m.eventId === input.eventId && m.clientMsgId === input.clientMsgId,
      );
      if (existing) return { message: clone(existing), created: false };

      const message: MessageRecord = {
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        moderatedAt: input.moderatedBy ? new Date().toISOString() : null,
        displayedAt: null,
        ...input,
      };
      db.messages.push(message);
      await persist();
      return { message: clone(message), created: true };
    },

    async findByClientMsgId(eventId, clientMsgId) {
      const db = await load();
      const found = db.messages.find(
        (m) => m.eventId === eventId && m.clientMsgId === clientMsgId,
      );
      return found ? clone(found) : null;
    },

    async listReleased({ eventId, since, limit, now }) {
      const db = await load();
      const event = db.events.find((e) => e.id === eventId);
      const floor = [since, event?.clearedAt]
        .filter((v): v is string => Boolean(v))
        .sort()
        .at(-1);

      const visible = db.messages
        .filter((m) => m.eventId === eventId && m.status === "approved" && m.releasedAt)
        .filter((m) => m.releasedAt! <= now)
        .filter((m) => (floor ? m.releasedAt! > floor : true))
        .sort((a, b) =>
          a.releasedAt === b.releasedAt
            ? a.id.localeCompare(b.id)
            : a.releasedAt!.localeCompare(b.releasedAt!),
        );

      // Senza cursore siamo a un caricamento iniziale: interessa la coda
      // recente, non il replay di tutta la serata.
      const page = since ? visible.slice(0, limit) : visible.slice(-limit);
      return clone(page);
    },

    async listByStatus(eventId, status: MessageStatus, limit) {
      const db = await load();
      const rows = db.messages
        .filter((m) => m.eventId === eventId && m.status === status)
        // I messaggi veri passano sempre prima di quelli autogenerati: chi
        // modera deve smaltire prima le dediche reali. A parita' di fonte,
        // il piu' vecchio prima.
        .sort((a, b) => {
          if (a.source !== b.source) return a.source === "user" ? -1 : 1;
          return a.createdAt.localeCompare(b.createdAt);
        })
        .slice(0, limit);
      return clone(rows);
    },

    async listBodiesBySource(eventId, source) {
      const db = await load();
      return db.messages
        .filter((m) => m.eventId === eventId && m.source === source)
        .map((m) => m.body);
    },

    async moderate({ eventId, id, action, by, at, releasedAt }) {
      const db = await load();
      const message = db.messages.find((m) => m.id === id && m.eventId === eventId);
      if (!message) return null;

      if (action === "approve") {
        message.status = "approved";
        message.releasedAt = releasedAt;
        message.rejectReason = null;
      } else {
        message.status = "rejected";
        message.releasedAt = null;
        message.rejectReason = action === "remove" ? "removed" : "operator";
      }
      message.moderatedAt = at;
      message.moderatedBy = by;
      await persist();
      return clone(message);
    },

    async markDisplayed(eventId, ids, at) {
      if (ids.length === 0) return;
      const db = await load();
      const wanted = new Set(ids);
      let touched = false;
      for (const message of db.messages) {
        if (message.eventId === eventId && wanted.has(message.id) && !message.displayedAt) {
          message.displayedAt = at;
          touched = true;
        }
      }
      if (touched) await persist();
    },

    async countRecent(query: RateLimitQuery) {
      const db = await load();
      return db.messages.filter((m) => {
        if (m.eventId !== query.eventId) return false;
        if (m.createdAt < query.sinceIso) return false;
        if (query.ipHash && m.ipHash !== query.ipHash) return false;
        if (query.sessionId && m.sessionId !== query.sessionId) return false;
        return true;
      }).length;
    },

    async releaseAbandoned({ eventId, mode, now }) {
      const db = await load();
      const released: MessageRecord[] = [];
      const at = new Date(now).toISOString();

      for (const message of db.messages) {
        if (message.eventId !== eventId) continue;
        if (!shouldAutoRelease(message, mode, now)) continue;

        message.status = "approved";
        message.moderatedAt = at;
        message.moderatedBy = "auto";
        // Rilascio immediato: il ritardo di sicurezza serve a dare tempo a un
        // umano, e il messaggio ha gia' aspettato AUTO_RELEASE_DELAY_MS senza
        // che nessuno decidesse.
        message.releasedAt = at;
        released.push(clone(message));
      }

      if (released.length > 0) await persist();
      return released;
    },

    async stats(eventId) {
      const db = await load();
      const rows = db.messages.filter((m) => m.eventId === eventId);
      return {
        total: rows.length,
        approved: rows.filter((m) => m.status === "approved").length,
        pending: rows.filter((m) => m.status === "pending").length,
        rejected: rows.filter((m) => m.status === "rejected").length,
      };
    },

    async countRotating(eventId, clearedAt, now) {
      const db = await load();
      return db.messages.filter((m) => {
        if (m.eventId !== eventId) return false;
        if (m.status !== "approved" || !m.releasedAt) return false;
        if (m.releasedAt > now) return false;
        if (clearedAt && m.releasedAt <= clearedAt) return false;
        return true;
      }).length;
    },

    async deleteAllMessages(eventId) {
      const db = await load();
      const before = db.messages.length;
      db.messages = db.messages.filter((m) => m.eventId !== eventId);
      await persist();
      return before - db.messages.length;
    },
  };
}

/** Solo per i test: azzera lo stato in memoria. */
export function __resetMemoryRepository(): void {
  state.snapshot = empty();
}
