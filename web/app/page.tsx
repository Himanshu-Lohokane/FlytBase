import Link from "next/link";
import { getBundle } from "@/lib/data";
import StatTile from "@/components/StatTile";
import SeverityBadge from "@/components/SeverityBadge";
import { formatTime, zoneLabel } from "@/lib/format";

export default function OverviewPage() {
  const bundle = getBundle();
  const { frames, events, alerts, property } = bundle;

  const patrolIds = new Set(frames.map((f) => f.patrol_id));
  const criticalCount = alerts.filter((a) => a.severity === "critical").length;
  const warningCount = alerts.filter((a) => a.severity === "warning").length;
  const vehicleEvents = events.filter((e) => e.category === "vehicle");
  const recurring = events.filter((e) => e.total_occurrences > 1);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">{property.name}</h1>
        <p className="mt-1 text-sm text-text-muted">
          Docked-drone patrol log &middot; {property.date} (incl. overnight patrols into the next morning)
        </p>
      </div>

      <div className="rounded-lg border border-series-blue/30 bg-series-blue/10 p-4 text-sm text-text-secondary">
        <strong className="text-text-primary">About this demo day:</strong> 9 of the 32 frames below (zone =
        Garage) are extracted from a real video clip and genuinely analyzed by Gemini vision &mdash; look for the
        &ldquo;real video&rdquo; tag on the Frame Log. The rest are authored scenarios (a text description standing
        in for a camera frame, per the assignment brief) built to exercise the alert rules realistically &mdash;
        there&rsquo;s no licensed footage of an actual nighttime intruder to test against. Both kinds flow through
        the identical perception &rarr; aggregation &rarr; alerting pipeline. Want to see it run on a video that
        isn&rsquo;t pre-baked?{" "}
        <Link href="/analyze" className="text-series-blue hover:underline">
          Try Analyze Your Video &rarr;
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Frames indexed" value={frames.length} sublabel={`${patrolIds.size} patrol sorties`} />
        <StatTile label="Entities tracked" value={events.length} sublabel={`${recurring.length} recurring today`} />
        <StatTile
          label="Critical alerts"
          value={criticalCount}
          accent={criticalCount > 0 ? "critical" : "good"}
          sublabel={criticalCount > 0 ? "needs review" : "all clear"}
        />
        <StatTile label="Warning alerts" value={warningCount} accent={warningCount > 0 ? "warning" : "good"} />
      </div>

      <section className="rounded-lg border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold text-text-primary">Daily narrative</h2>
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-text-secondary">{bundle.daily_narrative}</p>
      </section>

      <section className="rounded-lg border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold text-text-primary">Video summary (brownie point)</h2>
        <p className="mt-1 text-xs text-text-muted">
          One-sentence AI summary of the real video clip used to validate the vision pipeline (patrol P4, garage zone).
        </p>
        <p className="mt-2 text-sm italic text-text-secondary">&ldquo;{bundle.video_summary}&rdquo;</p>
      </section>

      <section className="rounded-lg border border-border bg-surface p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">Alerts raised today</h2>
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
        </ul>
      </section>

      <section className="rounded-lg border border-border bg-surface p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-primary">Recurring vehicles today</h2>
          <Link href="/events" className="text-xs text-series-blue hover:underline">
            View all events &rarr;
          </Link>
        </div>
        <ul className="mt-3 flex flex-col gap-2">
          {vehicleEvents.map((e) => (
            <li key={e.event_id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
              <span className="text-text-primary">{e.description}</span>
              <span className="text-text-muted">
                {e.total_occurrences}&times; today &middot; last seen {formatTime(e.last_seen)} ({zoneLabel(e.occurrences.at(-1)!.zone)})
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
