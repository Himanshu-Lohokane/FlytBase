import { getBundle } from "@/lib/data";
import { formatTime, zoneLabel } from "@/lib/format";

export default function EventsPage() {
  const bundle = getBundle();
  const events = [...bundle.events].sort((a, b) => b.total_occurrences - a.total_occurrences);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">Entity Events</h1>
        <p className="mt-1 text-sm text-text-muted">
          Frame-level sightings aggregated into entities &mdash; recurring vehicles/people are grouped with every
          occurrence (enter/exit time + zone), e.g. &ldquo;blue Ford F150 entered twice today&rdquo;. Built from the
          demo day&rsquo;s frames (mix of real video + authored scenarios &mdash; see Overview).
        </p>
      </div>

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
                {e.total_occurrences}&times; today &middot; first {formatTime(e.first_seen)} &middot; last{" "}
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
      </div>
    </div>
  );
}
