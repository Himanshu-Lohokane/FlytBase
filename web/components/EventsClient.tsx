"use client";

import { useMemo } from "react";
import type { EntityEvent } from "@/lib/types";
import { formatTime, zoneLabel } from "@/lib/format";
import { useUserUpload } from "@/lib/useUserUpload";
import { mergeEvents } from "@/lib/mergeUpload";

export default function EventsClient({ events: serverEvents }: { events: EntityEvent[] }) {
  const upload = useUserUpload();
  const events = useMemo(
    () => mergeEvents(serverEvents, upload).sort((a, b) => b.total_occurrences - a.total_occurrences),
    [serverEvents, upload]
  );

  return (
    <div className="flex flex-col gap-3">
      {events.map((e) => (
        <div key={e.event_id} className="rounded-lg border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] uppercase tracking-wide text-text-muted">
                {e.category}
              </span>
              <h2 className="text-sm font-semibold text-text-primary">{e.description}</h2>
            </div>
            <span className="tabular text-xs text-text-muted">
              {e.total_occurrences}&times; &middot; first {formatTime(e.first_seen)} &middot; last{" "}
              {formatTime(e.last_seen)}
            </span>
          </div>
          <ul className="mt-3 flex flex-col gap-1.5">
            {e.occurrences.map((o, i) => (
              <li key={i} className="tabular flex items-center gap-3 rounded-md bg-surface-raised px-3 py-1.5 text-xs text-text-secondary">
                <span className="text-text-primary">
                  {formatTime(o.enter_time)} &ndash; {formatTime(o.exit_time)}
                </span>
                <span>{zoneLabel(o.zone)}</span>
                <span>{o.duration_minutes} min</span>
                <span className="text-text-muted">{o.frame_ids.length} frame(s)</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {events.length === 0 && (
        <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-text-muted">
          No entities recorded.
        </div>
      )}
    </div>
  );
}
