export default function StatTile({
  label,
  value,
  sublabel,
  accent,
}: {
  label: string;
  value: string | number;
  sublabel?: string;
  accent?: "good" | "warning" | "critical";
}) {
  const accentColor =
    accent === "critical" ? "text-status-critical" : accent === "warning" ? "text-status-warning" : "text-text-primary";
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-text-muted">{label}</div>
      <div className={`tabular mt-1.5 text-2xl font-semibold ${accentColor}`}>{value}</div>
      {sublabel && <div className="mt-1 text-xs text-text-secondary">{sublabel}</div>}
    </div>
  );
}
