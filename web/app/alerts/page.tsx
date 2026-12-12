import { getBundle } from "@/lib/data";
import AlertsClient from "@/components/AlertsClient";

export default function AlertsPage() {
  const bundle = getBundle();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">Alerts</h1>
        <p className="mt-1 text-sm text-text-muted">
          Raised by deterministic rules over the structured perception output &mdash; perception only reports facts;
          these rules are the only place that decides something is alert-worthy. Includes anything flagged in a
          video you&rsquo;ve analyzed on this browser via Analyze Your Video.
        </p>
      </div>
      <AlertsClient alerts={bundle.alerts} />
    </div>
  );
}
