"use client";

import { useMemo } from "react";
import Link from "next/link";
import type { Alert, EntityEvent, Frame } from "@/lib/types";
import StatTile from "./StatTile";
import SeverityBadge from "./SeverityBadge";
import { formatTime, zoneLabel } from "@/lib/format";
import { useUserUpload } from "@/lib/useUserUpload";
import { mergeAlerts, mergeEvents, mergeFrames } from "@/lib/mergeUpload";

export default function OverviewClient({
  frames: serverFrames,
  events: serverEvents,
  alerts: serverAlerts,
}: {
  frames: Frame[];
  events: EntityEvent[];
  alerts: Alert[];
}) {
  const upload = useUserUpload();
  const frames = useMemo(() => mergeFrames(serverFrames, upload), [serverFrames, upload]);
  const events = useMemo(() => mergeEvents(serverEvents, upload), [serverEvents, upload]);
  const alerts = useMemo(
    () => mergeAlerts(serverAlerts, upload).sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
    [serverAlerts, upload]
  );

  const patrolIds = new Set(frames.map((f) => f.patrol_id));
  const criticalCount = alerts.filter((a) => a.severity === "critical").length;
  const warningCount = alerts.filter((a) => a.severity === "warning").length;
  const vehicleEvents = events.filter((e) => e.category === "vehicle");
  const recurring = events.filter((e) => e.total_occurrences > 1);

  return (
    <>
      {upload && (
        <div className="rounded-lg border border-series-orange/30 bg-series-orange/10 p-4 text-sm text-text-secondary">
          Including <strong className="text-text-primary">{upload.sourceName}</strong>, analyzed on this browser via{" "}
          <Link href="/analyze" className="text-series-orange hover:underline">Analyze Your Video</Link> &mdash;{" "}
          {upload.frames.length} frame(s), {upload.events.length} entit{upload.events.length === 1 ? "y" : "ies"},{" "}
          {upload.alerts.length} alert(s).
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Frames indexed" value={frames.length} sublabel={`${patrolIds.size} patrol sorties`} />
        <StatTile label="Entities tracked" value={events.length} sublabel={`${recurring.length} recurring`} />
        <StatTile
          label="Critical alerts"
          value={criticalCount}
          accent={criticalCount > 0 ? "critical" : "good"}
          sublabel={criticalCount > 0 ? "needs review" : "all clear"}
        />
        <StatTile label="Warning alerts" value={warningCount} accent={warningCount > 0 ? "warning" : "good"} />
      </div>

      <section className="rounded-lg border border-border bg-surface p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">Alerts raised</h2>
          <Link href="/alerts" className="text-xs text-series-blue hover:underline">
            View all &rarr;
          </Link>
        </div>
        <ul className="mt-3 flex flex-col gap-2">
          {alerts.map((a) => (
            <li key={a.alert_id} className="flex items-center gap-3 rounded-md border border-border px-3 py-2">
              <SeverityBadge severity={a.severity} />
              <span className="tabular text-xs text-text-muted">{formatTime(a.timestamp)}</span>
              <span className="text-sm text-text-primary">{a.message}</span>
            </li>
          ))}
          {alerts.length === 0 && <li className="text-sm text-text-muted">No alerts.</li>}
        </ul>
      </section>

      <section className="rounded-lg border border-border bg-surface p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">Recurring vehicles</h2>
          <Link href="/events" className="text-xs text-series-blue hover:underline">
            View all events &rarr;
          </Link>
        </div>
        <ul className="mt-3 flex flex-col gap-2">
          {vehicleEvents.map((e) => (
            <li key={e.event_id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
              <span className="text-text-primary">{e.description}</span>
              <span className="text-text-muted">
                {e.total_occurrences}&times; &middot; last seen {formatTime(e.last_seen)} ({zoneLabel(e.occurrences.at(-1)!.zone)})
              </span>
            </li>
          ))}
          {vehicleEvents.length === 0 && <li className="text-sm text-text-muted">No vehicles recorded.</li>}
        </ul>
      </section>
    </>
  );
}
