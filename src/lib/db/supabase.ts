import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { serverConfig } from "../config";
import type {
  EventRecord,
  MessageRecord,
  MessageSource,
  MessageStatus,
  ModerationMode,
  UserRecord,
  UserRole,
} from "../domain/types";
import type { NewMessage, RateLimitQuery, Repository } from "./types";

/**
 * Driver Postgres via Supabase.
 *
 * Usa PostgREST su HTTP, non una connessione TCP: da una funzione serverless
 * e' la differenza tra funzionare e esaurire il pool di connessioni al primo
 * burst. Non serve nessun pooler, nessuna gestione di `end()`.
 *
 * Le due operazioni che devono essere atomiche (inserimento idempotente e
 * sweeper del dead-man switch) sono funzioni SQL: farle come leggi-e-scrivi
 * dall'applicazione produrrebbe duplicati sotto concorrenza.
 */

interface MessageRow {
  id: string;
  event_id: string;
  body: string;
  author_name: string | null;
  status: MessageStatus;
  filter_verdict: MessageRecord["filterVerdict"];
  reject_reason: MessageRecord["rejectReason"];
  created_at: string;
  released_at: string | null;
  moderated_at: string | null;
  moderated_by: string | null;
  displayed_at: string | null;
  ip_hash: string;
  session_id: string;
  client_msg_id: string;
  source: MessageSource;
}

interface EventRow {
  id: string;
  slug: string;
  name: string;
  owner_id: string | null;
  display_key: string;
  copy: unknown;
  status: EventRecord["status"];
  moderation_mode: ModerationMode;
  closing_phrase: string | null;
  operator_last_seen_at: string | null;
  cleared_at: string | null;
  created_at: string;
  ended_at: string | null;
}

const toMessage = (r: MessageRow): MessageRecord => ({
  id: r.id,
  eventId: r.event_id,
  body: r.body,
  authorName: r.author_name,
  status: r.status,
  filterVerdict: r.filter_verdict,
  rejectReason: r.reject_reason,
  createdAt: r.created_at,
  releasedAt: r.released_at,
  moderatedAt: r.moderated_at,
  moderatedBy: r.moderated_by,
  displayedAt: r.displayed_at,
  ipHash: r.ip_hash,
  sessionId: r.session_id,
  clientMsgId: r.client_msg_id,
  source: r.source,
});

interface UserRow {
  id: string;
  role: UserRole;
  username: string;
  password_hash: string;
  created_at: string;
  disabled_at: string | null;
}

const toUser = (r: UserRow): UserRecord => ({
  id: r.id,
  role: r.role,
  username: r.username,
  passwordHash: r.password_hash,
  createdAt: r.created_at,
  disabledAt: r.disabled_at,
});

const toEvent = (r: EventRow): EventRecord => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  ownerId: r.owner_id,
  displayKey: r.display_key,
  copy: r.copy,
  status: r.status,
  moderationMode: r.moderation_mode,
  closingPhrase: r.closing_phrase,
  operatorLastSeenAt: r.operator_last_seen_at,
  clearedAt: r.cleared_at,
  createdAt: r.created_at,
  endedAt: r.ended_at,
});

let client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (client) return client;

  const { url, serviceRoleKey } = serverConfig.supabase;
  if (!url || !serviceRoleKey) {
    throw new Error(
      "DB_DRIVER=supabase richiede NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY",
    );
  }

  client = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

function fail(context: string, error: { message: string } | null): never {
  throw new Error(`Supabase (${context}): ${error?.message ?? "errore sconosciuto"}`);
}

/** Codice Postgres di `unique_violation`, come lo riporta PostgREST. */
const UNIQUE_VIOLATION = "23505";

export function createSupabaseRepository(): Repository {
  return {
    async ping() {
      const { error } = await getClient().from("events").select("id").limit(1);
      if (error) fail("ping", error);
    },

    async getUserByUsername(username) {
      const { data, error } = await getClient()
        .from("users")
        .select("*")
        .eq("username", username)
        .maybeSingle<UserRow>();
      if (error) fail("getUserByUsername", error);
      return data ? toUser(data) : null;
    },

    async redeemInvite({ codeHash, username, passwordHash }) {
      const { data, error } = await getClient().rpc("redeem_invite", {
        p_code_hash: codeHash,
        p_username: username,
        p_password_hash: passwordHash,
      });
      if (error) fail("redeemInvite", error);

      const row = (data as Array<{ user_id: string | null; error: string | null }>)[0];
      if (!row) fail("redeemInvite", { message: "nessuna riga restituita" });
      if (row.error === "invalid_invite" || row.error === "username_taken") {
        return { ok: false, reason: row.error };
      }
      if (!row.user_id) fail("redeemInvite", { message: row.error ?? "utente mancante" });

      const user = await this.getUserByUsername(username);
      if (!user) fail("redeemInvite", { message: "utente appena creato non trovato" });
      return { ok: true, user };
    },

    async createInvite(codeHash) {
      const { error } = await getClient().from("invites").insert({ code_hash: codeHash });
      if (error) fail("createInvite", error);
    },

    async setPasswordHash(userId, passwordHash) {
      const { error } = await getClient()
        .from("users")
        .update({ password_hash: passwordHash })
        .eq("id", userId);
      if (error) fail("setPasswordHash", error);
    },

    async setUserRole(userId, role) {
      const { error } = await getClient().from("users").update({ role }).eq("id", userId);
      if (error) fail("setUserRole", error);
    },

    async getUserById(userId) {
      const { data, error } = await getClient()
        .from("users")
        .select("*")
        .eq("id", userId)
        .maybeSingle<UserRow>();
      if (error) fail("getUserById", error);
      return data ? toUser(data) : null;
    },

    async listUsers() {
      // Due query e unione qui: sono decine di righe, non migliaia, e cosi'
      // non serve una relazione inversa events -> users in PostgREST.
      const [users, events] = await Promise.all([
        getClient().from("users").select("*").order("created_at", { ascending: true }),
        getClient().from("events").select("owner_id, name, slug").not("owner_id", "is", null),
      ]);
      if (users.error) fail("listUsers", users.error);
      if (events.error) fail("listUsers", events.error);

      const byOwner = new Map(
        (events.data as Array<{ owner_id: string; name: string; slug: string }>).map((e) => [
          e.owner_id,
          { name: e.name, slug: e.slug },
        ]),
      );
      return (users.data as UserRow[]).map((row) => ({
        user: toUser(row),
        event: byOwner.get(row.id) ?? null,
      }));
    },

    async setUserDisabled(userId, at) {
      const { error } = await getClient()
        .from("users")
        .update({ disabled_at: at })
        .eq("id", userId);
      if (error) fail("setUserDisabled", error);
    },

    async createSession({ tokenHash, userId, expiresAt }) {
      const { error } = await getClient()
        .from("sessions")
        .insert({ token_hash: tokenHash, user_id: userId, expires_at: expiresAt });
      if (error) fail("createSession", error);
    },

    async getSessionUser(tokenHash, now) {
      // Una sola andata e ritorno: la sessione e il suo utente insieme. Gira
      // a ogni richiesta del pannello, che fa polling di continuo.
      const { data, error } = await getClient()
        .from("sessions")
        .select("users!inner(*)")
        .eq("token_hash", tokenHash)
        .gt("expires_at", now)
        .maybeSingle<{ users: UserRow }>();
      if (error) fail("getSessionUser", error);
      if (!data || data.users.disabled_at) return null;
      return toUser(data.users);
    },

    async deleteSession(tokenHash) {
      const { error } = await getClient().from("sessions").delete().eq("token_hash", tokenHash);
      if (error) fail("deleteSession", error);
    },

    async deleteUserSessions(userId) {
      const { error } = await getClient().from("sessions").delete().eq("user_id", userId);
      if (error) fail("deleteUserSessions", error);
    },

    async getEvent(slug) {
      const { data, error } = await getClient()
        .from("events")
        .select("*")
        .eq("slug", slug)
        .maybeSingle<EventRow>();
      if (error) fail("getEvent", error);
      return data ? toEvent(data) : null;
    },

    async getEventByDisplayKey(displayKey) {
      const { data, error } = await getClient()
        .from("events")
        .select("*")
        .eq("display_key", displayKey)
        .maybeSingle<EventRow>();
      if (error) fail("getEventByDisplayKey", error);
      return data ? toEvent(data) : null;
    },

    async getEventByOwner(ownerId) {
      const { data, error } = await getClient()
        .from("events")
        .select("*")
        .eq("owner_id", ownerId)
        .maybeSingle<EventRow>();
      if (error) fail("getEventByOwner", error);
      return data ? toEvent(data) : null;
    },

    async createEvent(input) {
      const { data, error } = await getClient()
        .from("events")
        .insert({
          slug: input.slug,
          name: input.name,
          owner_id: input.ownerId,
          display_key: input.displayKey,
          moderation_mode: input.moderationMode,
        })
        .select("*")
        .single<EventRow>();

      if (error) {
        if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
          const ownerConflict = error.message.includes("events_owner_uniq");
          return { ok: false, reason: ownerConflict ? "owner_has_event" : "slug_taken" };
        }
        fail("createEvent", error);
      }
      return { ok: true, event: toEvent(data) };
    },

    async setEventOwner(eventId, ownerId) {
      const { error } = await getClient()
        .from("events")
        .update({ owner_id: ownerId })
        .eq("id", eventId);
      if (error) fail("setEventOwner", error);
    },

    async setEventTexts(eventId, { name, copy }) {
      const { error } = await getClient()
        .from("events")
        .update({ name, copy })
        .eq("id", eventId);
      if (error) fail("setEventTexts", error);
    },

    async setModerationMode(eventId, mode) {
      const { error } = await getClient()
        .from("events")
        .update({ moderation_mode: mode })
        .eq("id", eventId);
      if (error) fail("setModerationMode", error);
    },

    async setClosingPhrase(eventId, phrase) {
      const { error } = await getClient()
        .from("events")
        .update({ closing_phrase: phrase })
        .eq("id", eventId);
      if (error) fail("setClosingPhrase", error);
    },

    async clearDisplay(eventId, at) {
      const { error } = await getClient()
        .from("events")
        .update({ cleared_at: at })
        .eq("id", eventId);
      if (error) fail("clearDisplay", error);
    },

    async endEvent(eventId, at) {
      const { error } = await getClient()
        .from("events")
        .update({ status: "ended", ended_at: at })
        .eq("id", eventId);
      if (error) fail("endEvent", error);
    },

    async reopenEvent(eventId) {
      const { error } = await getClient()
        .from("events")
        .update({ status: "live", ended_at: null })
        .eq("id", eventId);
      if (error) fail("reopenEvent", error);
    },

    async touchOperator(eventId, at) {
      const { error } = await getClient()
        .from("events")
        .update({ operator_last_seen_at: at })
        .eq("id", eventId);
      if (error) fail("touchOperator", error);
    },

    async getOperatorLastSeen(eventId) {
      const { data, error } = await getClient()
        .from("events")
        .select("operator_last_seen_at")
        .eq("id", eventId)
        .maybeSingle<{ operator_last_seen_at: string | null }>();
      if (error) fail("getOperatorLastSeen", error);
      return data?.operator_last_seen_at ?? null;
    },

    async insertMessage(input: NewMessage) {
      const { data, error } = await getClient().rpc("insert_message_idempotent", {
        p_event_id: input.eventId,
        p_body: input.body,
        p_author_name: input.authorName,
        p_status: input.status,
        p_filter_verdict: input.filterVerdict,
        p_reject_reason: input.rejectReason,
        p_released_at: input.releasedAt,
        p_moderated_by: input.moderatedBy,
        p_ip_hash: input.ipHash,
        p_session_id: input.sessionId,
        p_client_msg_id: input.clientMsgId,
        p_source: input.source,
      });
      if (error) fail("insertMessage", error);

      const row = (data as Array<{ message: MessageRow; created: boolean }>)[0];
      if (!row) fail("insertMessage", { message: "nessuna riga restituita" });
      return { message: toMessage(row.message), created: row.created };
    },

    async findByClientMsgId(eventId, clientMsgId) {
      const { data, error } = await getClient()
        .from("messages")
        .select("*")
        .eq("event_id", eventId)
        .eq("client_msg_id", clientMsgId)
        .maybeSingle<MessageRow>();
      if (error) fail("findByClientMsgId", error);
      return data ? toMessage(data) : null;
    },

    async listReleased({ eventId, since, limit, now }) {
      const event = await getClient()
        .from("events")
        .select("cleared_at")
        .eq("id", eventId)
        .maybeSingle<{ cleared_at: string | null }>();

      const floor = [since, event.data?.cleared_at]
        .filter((v): v is string => Boolean(v))
        .sort()
        .at(-1);

      let query = getClient()
        .from("messages")
        .select("*")
        .eq("event_id", eventId)
        .eq("status", "approved")
        .not("released_at", "is", null)
        // Il ritardo di sicurezza e' implementato spostando `released_at` nel
        // futuro: qui basta non restituire cio' che non e' ancora maturato.
        .lte("released_at", now);

      if (floor) query = query.gt("released_at", floor);

      // Senza cursore siamo a un caricamento iniziale: interessa la coda
      // recente, non il replay di tutta la serata.
      const { data, error } = since
        ? await query.order("released_at", { ascending: true }).order("id").limit(limit)
        : await query.order("released_at", { ascending: false }).order("id").limit(limit);
      if (error) fail("listReleased", error);

      const rows = (data as MessageRow[]).map(toMessage);
      return since ? rows : rows.reverse();
    },

    async listByStatus(eventId, status, limit) {
      const { data, error } = await getClient()
        .from("messages")
        .select("*")
        .eq("event_id", eventId)
        .eq("status", status)
        // I messaggi veri passano sempre prima di quelli autogenerati: chi
        // modera deve smaltire prima le dediche reali. Solo due valori
        // possibili ("user" | "synthetic"), e "user" > "synthetic" in ordine
        // alfabetico: descending li mette nell'ordine che vogliamo.
        .order("source", { ascending: false })
        .order("created_at", { ascending: true })
        .limit(limit);
      if (error) fail("listByStatus", error);
      return (data as MessageRow[]).map(toMessage);
    },

    async listBodiesBySource(eventId, source) {
      const { data, error } = await getClient()
        .from("messages")
        .select("body")
        .eq("event_id", eventId)
        .eq("source", source);
      if (error) fail("listBodiesBySource", error);
      return (data as Array<{ body: string }>).map((r) => r.body);
    },

    async moderate({ eventId, id, action, by, at, releasedAt }) {
      const patch =
        action === "approve"
          ? { status: "approved", released_at: releasedAt, reject_reason: null }
          : {
              status: "rejected",
              released_at: null,
              reject_reason: action === "remove" ? "removed" : "operator",
            };

      const { data, error } = await getClient()
        .from("messages")
        .update({ ...patch, moderated_at: at, moderated_by: by })
        .eq("id", id)
        .eq("event_id", eventId)
        .select("*")
        .maybeSingle<MessageRow>();
      if (error) fail("moderate", error);
      return data ? toMessage(data) : null;
    },

    async markDisplayed(eventId, ids, at) {
      if (ids.length === 0) return;
      const { error } = await getClient()
        .from("messages")
        .update({ displayed_at: at })
        .eq("event_id", eventId)
        .in("id", [...ids])
        .is("displayed_at", null);
      if (error) fail("markDisplayed", error);
    },

    async countRecent(query: RateLimitQuery) {
      let q = getClient()
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("event_id", query.eventId)
        .gte("created_at", query.sinceIso);

      if (query.ipHash) q = q.eq("ip_hash", query.ipHash);
      if (query.sessionId) q = q.eq("session_id", query.sessionId);

      const { count, error } = await q;
      if (error) fail("countRecent", error);
      return count ?? 0;
    },

    async releaseAbandoned({ eventId, mode }) {
      if (mode === "manual") return [];

      const { data, error } = await getClient().rpc("release_abandoned", {
        p_event_id: eventId,
        p_min_age_s: Math.ceil(serverConfig.moderation.autoReleaseDelayMs / 1000),
      });
      if (error) fail("releaseAbandoned", error);
      return (data as MessageRow[]).map(toMessage);
    },

    async stats(eventId) {
      const countFor = async (status?: MessageStatus) => {
        let q = getClient()
          .from("messages")
          .select("id", { count: "exact", head: true })
          .eq("event_id", eventId);
        if (status) q = q.eq("status", status);
        const { count, error } = await q;
        if (error) fail("stats", error);
        return count ?? 0;
      };

      const [total, approved, pending, rejected] = await Promise.all([
        countFor(),
        countFor("approved"),
        countFor("pending"),
        countFor("rejected"),
      ]);
      return { total, approved, pending, rejected };
    },

    async countRotating(eventId, clearedAt, now) {
      let query = getClient()
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("event_id", eventId)
        .eq("status", "approved")
        .not("released_at", "is", null)
        .lte("released_at", now);

      if (clearedAt) query = query.gt("released_at", clearedAt);

      const { count, error } = await query;
      if (error) fail("countRotating", error);
      return count ?? 0;
    },

    async deleteAllMessages(eventId) {
      const { data, error } = await getClient()
        .from("messages")
        .delete()
        .eq("event_id", eventId)
        .select("id");
      if (error) fail("deleteAllMessages", error);
      return (data as MessageRow[]).length;
    },
  };
}
