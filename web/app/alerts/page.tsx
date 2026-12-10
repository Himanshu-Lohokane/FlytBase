import { getBundle } from "@/lib/data";
import SeverityBadge from "@/components/SeverityBadge";
import { formatDateTime, titleCase, zoneLabel } from "@/lib/format";

export default function AlertsPage() {
  const bundle = getBundle();
  const alerts = [...bundle.alerts].sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">Alerts</h1>
        <p className="mt-1 text-sm text-text-muted">
          Raised by deterministic rules over the structured perception output &mdash; perception only reports facts;
          these rules are the only place that decides something is alert-worthy.
        </p>
      </div>

      {alerts.length === 0 && (
        <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-text-muted">
          No alerts raised.
        </div>
      )}

      <div className="flex flex-col gap-3">
        {alerts.map((a) => (
          <div key={a.alert_id} className="rounded-lg border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center gap-3">
              <SeverityBadge severity={a.severity} />
              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-text-muted">
                {titleCase(a.type)}
              </span>
              <span className="tabular text-xs text-text-muted">{formatDateTime(a.timestamp)}</span>
              <span className="text-xs text-text-muted">{zoneLabel(a.zone)}</span>
            </div>
            <p className="mt-2 text-sm text-text-primary">{a.message}</p>
            <p className="mt-1 text-xs text-text-secondary">
              <span className="font-medium text-text-muted">Recommended action: </span>
              {a.recommended_action}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
