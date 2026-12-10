import type { AlertSeverity } from "@/lib/types";

const STYLE: Record<AlertSeverity, { bg: string; fg: string; icon: string; label: string }> = {
  critical: { bg: "bg-status-critical/15", fg: "text-status-critical", icon: "▲", label: "Critical" },
  warning: { bg: "bg-status-warning/15", fg: "text-status-warning", icon: "▲", label: "Warning" },
  info: { bg: "bg-series-blue/15", fg: "text-series-blue", icon: "●", label: "Info" },
};

export default function SeverityBadge({ severity }: { severity: AlertSeverity }) {
  const s = STYLE[severity];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${s.bg} ${s.fg}`}>
      <span aria-hidden>{s.icon}</span>
      {s.label}
    </span>
  );
}
