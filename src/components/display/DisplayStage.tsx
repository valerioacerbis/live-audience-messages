"use client";

import { useDisplayEngine } from "@/lib/display/useDisplayEngine";
import { DisplayScene } from "./DisplayScene";
import type { DisplayEvent } from "./DisplayModeSwitch";

/** Il display vero: messaggi dal server, realtime e polling di riserva. */
export function DisplayStage({
  event,
  rendererName,
}: {
  event: DisplayEvent;
  rendererName?: string;
}) {
  const { state, connection } = useDisplayEngine(
    event.slug,
    event.displayKey,
    event.closingPhrase,
  );
  return (
    <DisplayScene
      state={state}
      status={connection.status}
      eventName={event.name}
      rendererName={rendererName}
    />
  );
}
