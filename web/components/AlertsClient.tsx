"use client";

import { useMemo } from "react";
import type { Alert } from "@/lib/types";
import SeverityBadge from "./SeverityBadge";
import { formatDateTime, titleCase, zoneLabel } from "@/lib/format";
import { useUserUpload } from "@/lib/useUserUpload";
import { mergeAlerts } from "@/lib/mergeUpload";

export default function AlertsClient({ alerts: serverAlerts }: { alerts: Alert[] }) {
  const upload = useUserUpload();
  const alerts = useMemo(
    () => mergeAlerts(serverAlerts, upload).sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
    [serverAlerts, upload]
  );

  return (
    <>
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
    </>
  );
}
