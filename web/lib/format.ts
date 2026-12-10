export function formatTime(iso: string): string {
  const [, time] = iso.split("T");
  return time.slice(0, 5);
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso + (iso.endsWith("Z") ? "" : ""));
  return iso.replace("T", " ").slice(0, 16);
}

export function zoneLabel(zone: string): string {
  return zone.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
