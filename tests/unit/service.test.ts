import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { beforeEach, describe, expect, it } from "vitest";

process.env.MEMORY_DB_FILE = ".data/test-messages.json";

const { getRepository } = await import("@/lib/db");
const { createMessage, getFeed, findEventBySlug } = await import("@/lib/service/messages");
const {
  addSyntheticMessages,
  getAdminSnapshot,
  setClosingPhrase,
  setEventTexts,
  setModerationMode,
} = await import("@/lib/service/admin");
const {
  createEventForUser,
  createInvite,
  getAccount,
  login,
  logout,
  resetPassword,
  setAccountDisabled,
  signup,
  createInviteAs,
  listAccounts,
  resetPasswordAs,
  setDisabledAs,
  setRole,
} = await import("@/lib/service/accounts");
const { markDisplayed, moderateMessage } = await import("@/lib/service/admin");
const { __resetMemoryRepository } = await import("@/lib/db/memory");
const { serverConfig } = await import("@/lib/config");

/**
 * Test di integrazione sul service layer, con il driver `memory`.
 *
 * Copre il comportamento visto dall'esterno — cosa succede a un messaggio dal
 * momento in cui arriva — senza passare da HTTP. E' il livello a cui vivono i
 * bug che contano davvero durante un concerto.
 */

/** Frasi pronte dell'evento di prova: il pool non sta piu' nel codice. */
const POOL = Array.from({ length: 40 }, (_, i) => ({
  body: `Frase pronta numero ${i + 1}`,
  name: i % 2 === 0 ? "Anna" : null,
}));

/** Slug casuale dell'evento creato in `beforeEach`. */
let SLUG = "";

/** Un account vero (invito, registrazione) con il suo evento e le sue frasi pronte. */
async function createTestEvent(username: string) {
  const invite = await createInvite();
  const registered = await signup({ invite, username, password: "password-di-prova" });
  if (!registered.ok) throw new Error(registered.error);
  const account = await getAccount(registered.token);
  const created = await createEventForUser(account!.user, `Evento di ${username}`);
  if (!created.ok) throw new Error(created.error);
  await setEventTexts(created.event, {
    name: created.event.name,
    copy: {},
    fillerPhrases: POOL,
  });
  return { token: registered.token, event: (await findEventBySlug(created.event.slug))! };
}

/**
 * L'evento come lo rilegge una richiesta nuova. Le funzioni di servizio
 * ricevono l'evento gia' caricato, come in produzione dove ogni richiesta lo
 * rilegge: dopo un cambio di modalita' va riletto anche qui.
 */
async function reload() {
  return (await findEventBySlug(SLUG))!;
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    eventSlug: SLUG,
    body: "Grazie per questa serata incredibile",
    name: null,
    clientMsgId: randomUUID(),
    sessionId: randomUUID(),
    elapsedMs: 6000,
    ...overrides,
  } as Parameters<typeof createMessage>[0];
}

const ctx = { ipHash: "hash-di-test" };

/** Stringa lunga `n` senza corse di caratteri ripetuti (vedi `CHAR_FLOOD` in sanitize.ts). */
function variedText(n: number): string {
  return Array.from({ length: n }, (_, i) => (i % 10).toString()).join("");
}

beforeEach(async () => {
  __resetMemoryRepository();
  await rm(".data/test-messages.json", { force: true });
  SLUG = (await createTestEvent("tester")).event.slug;
});

describe("createMessage", () => {
  it("dice al telefono quanti secondi aspettare prima del prossimo invio", async () => {
    const { enabled, session } = serverConfig.rateLimit;
    const expected = enabled && session.max > 0 ? Math.ceil(session.windowMs / 1000) : 0;
    const result = await createMessage(payload(), ctx);
    expect(result.body.cooldownSeconds).toBe(expected);
  });

  it("accetta un messaggio normale", async () => {
    const result = await createMessage(payload(), ctx);
    expect(result.status).toBe(200);
    expect(result.body.status).toBe("received");
  });

  it("scarta in silenzio il honeypot, con una risposta identica a un successo", async () => {
    const result = await createMessage(payload({ hp: "spam" }), ctx);

    expect(result.status).toBe(200);
    expect(result.body.status).toBe("received");

    // Nulla e' stato salvato: al bot non diciamo che l'abbiamo riconosciuto.
    const event = await reload();
    expect((await getRepository().stats(event.id)).total).toBe(0);
  });

  it("scarta in silenzio un invio troppo rapido per un umano", async () => {
    const result = await createMessage(payload({ elapsedMs: 200 }), ctx);
    expect(result.status).toBe(200);

    const event = await reload();
    expect((await getRepository().stats(event.id)).total).toBe(0);
  });

  it("rifiuta un messaggio vuoto con un messaggio comprensibile", async () => {
    const result = await createMessage(payload({ body: "   " }), ctx);
    expect(result.status).toBe(400);
    expect(String(result.body.message)).toMatch(/scrivi qualcosa/i);
  });

  it("rifiuta un messaggio oltre il limite di caratteri", async () => {
    // Testo vario, non un carattere ripetuto: il sanitizer collassa i
    // flooding di caratteri, quindi "a" x 500 diventerebbe legittimamente
    // corto e non proverebbe niente.
    const lungo = "Grazie mille per questa serata meravigliosa. ".repeat(10);
    const result = await createMessage(payload({ body: lungo }), ctx);

    expect(result.status).toBe(400);
    expect(String(result.body.message)).toMatch(/80 caratteri/);
  });

  it("collassa il flooding di caratteri invece di rifiutarlo", async () => {
    const result = await createMessage(payload({ body: `GRANDI${"I".repeat(400)}` }), ctx);
    expect(result.status).toBe(200);
  });

  it("salva i contenuti bloccati senza dirlo a chi li ha scritti", async () => {
    const result = await createMessage(payload({ body: "sei un frocio" }), ctx);

    // Stessa identica risposta di un invio riuscito.
    expect(result.status).toBe(200);
    expect(result.body.status).toBe("received");

    const event = await reload();
    const stats = await getRepository().stats(event.id);
    expect(stats.rejected).toBe(1);
    expect(stats.approved).toBe(0);

    // E soprattutto: non arriva mai al display.
    const feed = await getFeed(await reload(), { since: null, limit: 100 });
    expect(feed.messages).toHaveLength(0);
  });
});

describe("idempotenza", () => {
  it("il rinvio dello stesso messaggio restituisce lo stesso id", async () => {
    const input = payload();

    const first = await createMessage(input, ctx);
    const second = await createMessage(input, ctx);

    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);

    const event = await reload();
    expect((await getRepository().stats(event.id)).total).toBe(1);
  });

  it("il rinvio passa anche quando il rate limit sarebbe scattato", async () => {
    // La regressione che conta: su una rete che perde le risposte, chi
    // ritocca INVIA deve ricevere la conferma, non "aspetta un attimo".
    // Con i controlli nell'ordine sbagliato questo test fallisce con un 429.
    const input = payload();
    await createMessage(input, ctx);

    // Con RL_SESSION_MAX=1 la sessione ha gia' esaurito la sua finestra.
    expect(serverConfig.rateLimit.session.max).toBe(1);

    const retry = await createMessage(input, ctx);
    expect(retry.status).toBe(200);
  });

  it("un messaggio diverso dalla stessa sessione viene invece limitato", async () => {
    const sessionId = randomUUID();
    await createMessage(payload({ sessionId }), ctx);
    const other = await createMessage(
      payload({ sessionId, body: "Un altro messaggio" }),
      ctx,
    );

    expect(other.status).toBe(429);
    expect(other.headers?.["Retry-After"]).toBeDefined();
  });
});

describe("feed del display", () => {
  it("non mostra nulla prima della finestra di sicurezza", async () => {
    await createMessage(payload(), ctx);

    // In modalita' non presidiata i messaggi puliti sono approvati, ma con
    // `released_at` spostato avanti: e' la finestra per fermarli.
    const immediate = await getFeed(await reload(), { since: null, limit: 100 });
    expect(immediate.messages).toHaveLength(0);
    expect(serverConfig.moderation.displayDelayMs).toBeGreaterThan(0);
  });

  it("restituisce il messaggio una volta scaduta la finestra", async () => {
    await createMessage(payload(), ctx);

    const event = await reload();
    const repo = getRepository();
    const [row] = await repo.listByStatus(event.id, "approved", 10);
    expect(row).toBeDefined();

    // Simulo il tempo trascorso arretrando il rilascio.
    await repo.moderate({
      eventId: event.id,
      id: row!.id,
      action: "approve",
      by: "operator",
      at: new Date().toISOString(),
      releasedAt: new Date(Date.now() - 1000).toISOString(),
    });

    const feed = await getFeed(await reload(), { since: null, limit: 100 });
    expect(feed.messages).toHaveLength(1);
    expect(feed.cursor).not.toBeNull();
  });

  it("il cursore non restituisce due volte lo stesso messaggio", async () => {
    await createMessage(payload(), ctx);

    const event = await reload();
    const repo = getRepository();
    const [row] = await repo.listByStatus(event.id, "approved", 10);
    await repo.moderate({
      eventId: event.id,
      id: row!.id,
      action: "approve",
      by: "operator",
      at: new Date().toISOString(),
      releasedAt: new Date(Date.now() - 1000).toISOString(),
    });

    const first = await getFeed(await reload(), { since: null, limit: 100 });
    expect(first.messages).toHaveLength(1);

    const second = await getFeed(await reload(), { since: first.cursor, limit: 100 });
    expect(second.messages).toHaveLength(0);
  });
});

describe("addSyntheticMessages", () => {
  it("in manuale restano in coda con l'etichetta 'synthetic'", async () => {
    await setModerationMode(await reload(), "manual");

    const result = await addSyntheticMessages(await reload(), 10);
    expect(result.added).toBe(10);

    const event = await reload();
    const pending = await getRepository().listByStatus(event.id, "pending", 100);
    expect(pending).toHaveLength(10);
    expect(pending.every((m) => m.source === "synthetic")).toBe(true);
    expect(pending.every((m) => m.filterVerdict === "clean")).toBe(true);

    // Non toccano il display finche' nessuno le approva.
    const feed = await getFeed(await reload(), { since: null, limit: 100 });
    expect(feed.messages).toHaveLength(0);
  });

  it("in automatica saltano dritte a schermo, come un messaggio reale 'clean'", async () => {
    await setModerationMode(await reload(), "auto");

    const result = await addSyntheticMessages(await reload(), 10);
    expect(result.added).toBe(10);

    const event = await reload();
    const approved = await getRepository().listByStatus(event.id, "approved", 100);
    expect(approved).toHaveLength(10);
    expect(approved.every((m) => m.source === "synthetic")).toBe(true);
  });

  it("due lotti di fila non ripetono una frase finche' il pool lo consente", async () => {
    await setModerationMode(await reload(), "manual");

    await addSyntheticMessages(await reload(), 10);
    await addSyntheticMessages(await reload(), 10);

    const event = await reload();
    const pending = await getRepository().listByStatus(event.id, "pending", 100);
    const bodies = pending.map((m) => m.body);
    expect(new Set(bodies).size).toBe(bodies.length);
  });

  it("un messaggio vero passa sempre prima delle autogenerate, anche se arrivato dopo", async () => {
    await setModerationMode(await reload(), "manual");

    // Le sintetiche sono gia' in coda da prima...
    await addSyntheticMessages(await reload(), 5);
    // ...poi arriva un messaggio reale.
    await createMessage(payload({ body: "Questa e' una dedica vera" }), ctx);

    const event = await reload();
    const pending = await getRepository().listByStatus(event.id, "pending", 100);

    expect(pending[0]!.source).toBe("user");
    expect(pending.slice(1).every((m) => m.source === "synthetic")).toBe(true);
  });

  it("una volta esaurito il pool non aggiunge piu' nulla, mai una ripetizione", async () => {
    await setModerationMode(await reload(), "manual");

    const total = POOL.length;
    let addedSoFar = 0;
    while (addedSoFar < total) {
      const batch = Math.min(10, total - addedSoFar);
      const result = await addSyntheticMessages(await reload(), 10);
      expect(result.added).toBe(batch);
      addedSoFar += result.added;
    }

    const exhausted = await addSyntheticMessages(await reload(), 10);
    expect(exhausted.added).toBe(0);
    expect(exhausted.available).toBe(0);

    const event = await reload();
    const pending = await getRepository().listByStatus(event.id, "pending", 200);
    const bodies = pending.map((m) => m.body);
    expect(pending).toHaveLength(total);
    expect(new Set(bodies).size).toBe(total);
  });

  it("getAdminSnapshot espone quante frasi pronte restano disponibili", async () => {
    await setModerationMode(await reload(), "manual");

    const before = await getAdminSnapshot(await reload());
    expect(before.syntheticAvailable).toBe(POOL.length);

    await addSyntheticMessages(await reload(), 10);

    const after = await getAdminSnapshot(await reload());
    expect(after.syntheticAvailable).toBe(POOL.length - 10);
  });
});

describe("setClosingPhrase", () => {
  it("senza override, getAdminSnapshot risolve al default applicativo", async () => {
    const snapshot = await getAdminSnapshot(await reload());
    expect(snapshot.event.closingPhrase).toBe(serverConfig.event.closingPhrase);
  });

  it("una frase entro il limite viene salvata e risolta ovunque", async () => {
    const result = await setClosingPhrase(await reload(), "Grazie e buonanotte");
    expect(result).toEqual({ ok: true });

    expect((await getAdminSnapshot(await reload())).event.closingPhrase).toBe("Grazie e buonanotte");
    expect((await getFeed(await reload(), { since: null, limit: 10 })).closingPhrase).toBe(
      "Grazie e buonanotte",
    );
  });

  it("una frase oltre il limite viene rifiutata e non tocca quella salvata prima", async () => {
    await setClosingPhrase(await reload(), "Frase valida");

    // Non un carattere ripetuto: `sanitizeText` collassa 5+ ripetizioni di
    // fila (protezione anti-flood), il che accorcerebbe la stringa e
    // vanificherebbe il test.
    const tooLong = variedText(serverConfig.limits.closingPhraseMaxLength + 1);
    const result = await setClosingPhrase(await reload(), tooLong);
    expect(result).toEqual({ ok: false, error: "too_long" });

    // Rifiutata: la frase precedente resta quella a schermo, non quella nuova.
    expect((await getAdminSnapshot(await reload())).event.closingPhrase).toBe("Frase valida");
  });

  it("una frase esattamente al limite viene accettata", async () => {
    const atLimit = variedText(serverConfig.limits.closingPhraseMaxLength);
    const result = await setClosingPhrase(await reload(), atLimit);
    expect(result).toEqual({ ok: true });
    expect((await getAdminSnapshot(await reload())).event.closingPhrase).toBe(atLimit);
  });

  it("una frase vuota o di soli spazi riporta al default applicativo", async () => {
    await setClosingPhrase(await reload(), "Prima la imposto");
    expect((await getAdminSnapshot(await reload())).event.closingPhrase).toBe("Prima la imposto");

    const result = await setClosingPhrase(await reload(), "   ");
    expect(result).toEqual({ ok: true });
    expect((await getAdminSnapshot(await reload())).event.closingPhrase).toBe(
      serverConfig.event.closingPhrase,
    );
  });
});

describe("account", () => {
  it("un invito crea un solo account: la seconda registrazione con lo stesso codice fallisce", async () => {
    const invite = await createInvite();
    const first = await signup({ invite, username: "primo", password: "password-di-prova" });
    expect(first.ok).toBe(true);

    const second = await signup({ invite, username: "secondo", password: "password-di-prova" });
    expect(second).toEqual({ ok: false, error: "invalid_invite" });
  });

  it("uno username gia' preso non brucia l'invito", async () => {
    const invite = await createInvite();
    const taken = await signup({ invite, username: "tester", password: "password-di-prova" });
    expect(taken).toEqual({ ok: false, error: "username_taken" });

    const retry = await signup({ invite, username: "libero", password: "password-di-prova" });
    expect(retry.ok).toBe(true);
  });

  it("rifiuta username non validi e password troppo corte prima di toccare l'invito", async () => {
    const invite = await createInvite();
    expect(await signup({ invite, username: "a b", password: "password-di-prova" })).toEqual({
      ok: false,
      error: "invalid_username",
    });
    expect(await signup({ invite, username: "valido", password: "corta" })).toEqual({
      ok: false,
      error: "too_short",
    });
    expect((await signup({ invite, username: "valido", password: "password-di-prova" })).ok).toBe(
      true,
    );
  });

  it("login: username senza distinzione di maiuscole, password esatta", async () => {
    expect((await login("TESTER", "password-di-prova")).ok).toBe(true);
    expect((await login("tester", "password-sbagliata")).ok).toBe(false);
    expect((await login("nessuno", "password-di-prova")).ok).toBe(false);
  });

  it("un token inventato o chiuso con logout non apre niente", async () => {
    expect(await getAccount("token-inventato")).toBeNull();

    const session = await login("tester", "password-di-prova");
    if (!session.ok) throw new Error("login");
    expect((await getAccount(session.token))?.user.username).toBe("tester");

    await logout(session.token);
    expect(await getAccount(session.token)).toBeNull();
  });

  it("sospendere un account chiude le sue sessioni e impedisce di rientrare", async () => {
    const { token } = await createTestEvent("sospeso");
    await setAccountDisabled("sospeso", true);

    expect(await getAccount(token)).toBeNull();
    expect((await login("sospeso", "password-di-prova")).ok).toBe(false);

    await setAccountDisabled("sospeso", false);
    expect((await login("sospeso", "password-di-prova")).ok).toBe(true);
  });

  it("il reset della password chiude le sessioni aperte", async () => {
    const { token } = await createTestEvent("smemorato");
    await resetPassword("smemorato", "password-nuova-di-zecca");

    expect(await getAccount(token)).toBeNull();
    expect((await login("smemorato", "password-di-prova")).ok).toBe(false);
    expect((await login("smemorato", "password-nuova-di-zecca")).ok).toBe(true);
  });

  it("un account ha un solo evento", async () => {
    const { token } = await createTestEvent("unico");
    const account = await getAccount(token);
    const again = await createEventForUser(account!.user, "Un secondo evento");
    expect(again).toEqual({ ok: false, error: "already_exists" });
  });
});

describe("isolamento tra eventi", () => {
  /** Un messaggio di B, gia' approvato e visibile sul display di B. */
  async function messageOfB() {
    const b = await createTestEvent("evento-b");
    await setModerationMode(b.event, "auto");
    await createMessage(
      payload({ eventSlug: b.event.slug, body: "Messaggio dell'evento B" }),
      ctx,
    );
    const [row] = await getRepository().listByStatus(b.event.id, "approved", 10);
    return { b: b.event, row: row! };
  }

  it("un evento non puo' moderare i messaggi di un altro, nemmeno conoscendone l'id", async () => {
    const { row } = await messageOfB();

    const result = await moderateMessage(await reload(), row.id, "remove");
    expect(result).toEqual({ ok: false });

    const [still] = await getRepository().listByStatus(row.eventId, "approved", 10);
    expect(still?.id).toBe(row.id);
  });

  it("il display di un evento non segna come visti i messaggi di un altro", async () => {
    const { b, row } = await messageOfB();

    await markDisplayed(await reload(), [row.id]);
    const [after] = await getRepository().listByStatus(b.id, "approved", 10);
    expect(after?.displayedAt).toBeNull();
  });

  it("il feed di un evento non contiene i messaggi di un altro", async () => {
    const { row } = await messageOfB();
    await getRepository().moderate({
      eventId: row.eventId,
      id: row.id,
      action: "approve",
      by: "operator",
      at: new Date().toISOString(),
      releasedAt: new Date(Date.now() - 1000).toISOString(),
    });

    const feed = await getFeed(await reload(), { since: null, limit: 100 });
    expect(feed.messages).toHaveLength(0);
  });

  it("uno slug inesistente risponde 404 e non crea nessun evento", async () => {
    const result = await createMessage(payload({ eventSlug: "inventato" }), ctx);
    expect(result.status).toBe(404);
    expect(await findEventBySlug("inventato")).toBeNull();
  });
});

describe("ruoli: admin e organizer", () => {
  async function userOf(token: string) {
    return (await getAccount(token))!.user;
  }

  it("un account nuovo e' organizer, e un organizer non puo' fare niente da admin", async () => {
    const { token } = await createTestEvent("organizzatore");
    const organizer = await userOf(token);
    expect(organizer.role).toBe("organizer");

    await expect(listAccounts(organizer)).rejects.toThrow();
    await expect(createInviteAs(organizer)).rejects.toThrow();
    await expect(resetPasswordAs(organizer, organizer.id)).rejects.toThrow();
  });

  it("l'admin vede tutti gli account con il loro evento e crea inviti che funzionano", async () => {
    const { token } = await createTestEvent("capo");
    await setRole("capo", "admin");
    const admin = await userOf(token);

    const accounts = await listAccounts(admin);
    expect(accounts.map((a) => a.username).sort()).toEqual(["capo", "tester"]);
    expect(accounts.find((a) => a.username === "tester")?.event?.slug).toBe(SLUG);

    const invite = await createInviteAs(admin);
    expect((await signup({ invite, username: "nuovo", password: "password-di-prova" })).ok).toBe(true);
  });

  it("la password temporanea funziona e chiude le sessioni dell'account", async () => {
    const { token } = await createTestEvent("capo");
    await setRole("capo", "admin");
    const admin = await userOf(token);

    const session = await login("tester", "password-di-prova");
    if (!session.ok) throw new Error("login");
    const tester = (await getAccount(session.token))!.user;

    const temporary = await resetPasswordAs(admin, tester.id);
    expect(temporary).toMatch(/^[a-z2-9]{12}$/);
    expect(await getAccount(session.token)).toBeNull();
    expect((await login("tester", temporary!)).ok).toBe(true);
  });

  it("l'admin sospende e riattiva gli altri, ma non se stesso", async () => {
    const { token } = await createTestEvent("capo");
    await setRole("capo", "admin");
    const admin = await userOf(token);
    const tester = (await listAccounts(admin)).find((a) => a.username === "tester")!;

    expect(await setDisabledAs(admin, admin.id, true)).toEqual({ ok: false, error: "self" });

    expect(await setDisabledAs(admin, tester.id, true)).toEqual({ ok: true });
    expect((await login("tester", "password-di-prova")).ok).toBe(false);
    expect(await setDisabledAs(admin, tester.id, false)).toEqual({ ok: true });
    expect((await login("tester", "password-di-prova")).ok).toBe(true);
  });
});

describe("setEventTexts con la frase finale", () => {
  it("salva testi e frase finale insieme", async () => {
    const result = await setEventTexts(await reload(), {
      name: "Tributo",
      copy: { title: "Titolo nuovo" },
      fillerPhrases: POOL,
      closingPhrase: "Buonanotte",
    });
    expect(result).toEqual({ ok: true });
    const event = await reload();
    expect(event.name).toBe("Tributo");
    expect((await getFeed(event, { since: null, limit: 10 })).closingPhrase).toBe("Buonanotte");
  });

  it("con la frase finale troppo lunga non salva niente, nemmeno gli altri testi", async () => {
    const before = await reload();
    const result = await setEventTexts(before, {
      name: "Nome che non deve passare",
      copy: {},
      fillerPhrases: POOL,
      closingPhrase: variedText(serverConfig.limits.closingPhraseMaxLength + 1),
    });
    expect(result.ok).toBe(false);
    expect((await reload()).name).toBe(before.name);
  });
});
