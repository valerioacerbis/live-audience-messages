"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";

import type { PublicMessage } from "../domain/types";
import {
  displayReducer,
  initialDisplayState,
  type DisplayState,
} from "./engine";
import { useDisplayClock } from "./useDisplayClock";
import { useMessageStream, type MessageStreamState } from "./useMessageStream";

const CACHE_LIMIT = 30;

/**
 * Una cache per evento: lo stesso browser puo' aprire il display di due
 * eventi diversi (le prove di due account sullo stesso portatile), e i
 * messaggi dell'uno non devono mai ricomparire sullo schermo dell'altro.
 */
function cacheKey(eventSlug: string): string {
  return `lam:display:cache:${eventSlug}`;
}

interface CachedFeed {
  cursor: string | null;
  messages: PublicMessage[];
}

/**
 * Cache locale del feed.
 *
 * Copre un caso preciso: il portatile del display si ricarica (o il browser
 * riparte) proprio mentre la rete non c'e'. Senza cache lo schermo resterebbe
 * sulla schermata di attesa finche' la rete non torna; con la cache riprende
 * da dov'era. E' poco codice per uno scenario che, con una connessione in
 * tethering, non e' affatto improbabile.
 */
function readCache(eventSlug: string): CachedFeed | null {
  try {
    const raw = window.localStorage.getItem(cacheKey(eventSlug));
    return raw ? (JSON.parse(raw) as CachedFeed) : null;
  } catch {
    return null;
  }
}

function writeCache(eventSlug: string, feed: CachedFeed): void {
  try {
    window.localStorage.setItem(cacheKey(eventSlug), JSON.stringify(feed));
  } catch {
    // localStorage pieno o disabilitato: e' una comodita', non un requisito.
  }
}

function clearCache(eventSlug: string): void {
  try {
    window.localStorage.removeItem(cacheKey(eventSlug));
  } catch {
    // Idem: se non si riesce a scrivere, non si riusciva nemmeno a leggere prima.
  }
}

export interface DisplayEngine {
  state: DisplayState;
  connection: MessageStreamState;
}

export function useDisplayEngine(
  eventSlug: string,
  displayKey: string,
  closingPhrase: string,
): DisplayEngine {
  const [state, dispatch] = useReducer(displayReducer, closingPhrase, initialDisplayState);

  // Lo stream legge il cursore da qui quando fa una fetch, cioe' sempre dopo
  // il render: l'aggiornamento in un effetto e' abbastanza tempestivo.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  const onMessages = useCallback((messages: PublicMessage[]) => {
    dispatch({ type: "ingest", messages, now: Date.now() });
  }, []);

  const onRemove = useCallback((id: string) => {
    dispatch({ type: "remove", id, now: Date.now() });
  }, []);

  const onClear = useCallback(() => {
    dispatch({ type: "clear", now: Date.now() });
    // Il panic button e' pensato per essere irreversibile: se la cache locale
    // sopravvivesse, un refresh subito dopo rimetterebbe a schermo cio' che
    // si voleva togliere, prima ancora che il feed dal server torni vuoto.
    clearCache(eventSlug);
  }, [eventSlug]);

  const onEndedChange = useCallback((value: boolean) => {
    dispatch({ type: "ended", value });
  }, []);

  const onClosingPhraseChange = useCallback((value: string) => {
    dispatch({ type: "closingPhrase", value });
  }, []);

  const getCursor = useCallback(() => stateRef.current.cursor, []);

  const connection = useMessageStream(eventSlug, displayKey, {
    onMessages,
    onRemove,
    onClear,
    onEndedChange,
    onClosingPhraseChange,
    getCursor,
  });

  /* --- ripartenza a freddo dalla cache --- */
  useEffect(() => {
    const cached = readCache(eventSlug);
    if (cached?.messages.length) {
      dispatch({ type: "restoreCache", messages: cached.messages, now: Date.now() });
    }
  }, [eventSlug]);

  useEffect(() => {
    if (state.all.length === 0) return;
    writeCache(eventSlug, { cursor: state.cursor, messages: state.all.slice(-CACHE_LIMIT) });
  }, [eventSlug, state.all, state.cursor]);

  useDisplayClock(dispatch);

  /* --- telemetria dei messaggi andati in onda (best-effort) --- */
  const reported = useRef(new Set<string>());
  useEffect(() => {
    const unreported = state.all.filter((m) => !reported.current.has(m.id));
    if (unreported.length === 0) return;

    for (const message of unreported) reported.current.add(message.id);

    void fetch("/api/messages/seen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: displayKey, ids: unreported.map((m) => m.id) }),
      keepalive: true,
    }).catch(() => {
      // Telemetria: se fallisce, lo spettacolo continua.
    });
  }, [displayKey, state.all]);

  return useMemo(() => ({ state, connection }), [state, connection]);
}
