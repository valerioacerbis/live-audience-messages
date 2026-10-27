"use client";

import { useEffect } from "react";

/**
 * Segnale di presenza dell'operatore per le pagine del pannello che non
 * mostrano la coda (menu, link e QR).
 *
 * Il dead-man switch considera presente chi interroga `/api/admin/queue`:
 * senza questo, aprire il menu per un minuto farebbe risultare il moderatore
 * assente proprio mentre e' li'. Best-effort: un errore non mostra niente,
 * ci pensa il giro successivo.
 */
const HEARTBEAT_MS = 3000;

export function OperatorHeartbeat() {
  useEffect(() => {
    const ping = () => {
      void fetch("/api/admin/queue", { cache: "no-store" }).catch(() => {});
    };
    ping();
    const timer = window.setInterval(ping, HEARTBEAT_MS);
    return () => window.clearInterval(timer);
  }, []);

  return null;
}
