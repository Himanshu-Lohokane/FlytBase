// Client-side persistence for "Analyze Your Video" results.
//
// Why localStorage and not a database: the deployed app has no database -
// the demo day's data is a static file read at request time (see
// lib/data.ts), which is the right call for that fixed dataset but can't
// accept writes on Vercel (serverless functions don't have a persistent,
// shared filesystem). Standing up a real database for one upload-and-view
// feature is listed as a next step in REPORT.md. Until then, this keeps the
// most recently analyzed video's results in the browser and merges them
// into every dashboard page on the client - genuinely reflected across
// Overview/Frame Log/Events/Alerts for the person who uploaded it, just not
// shared with other visitors or other browsers.
import type { Alert, EntityEvent, Frame } from "./types";

const KEY = "flytbase_user_upload_v1";

export interface UserUpload {
  id: string;
  sourceName: string;
  uploadedAt: string;
  frames: Frame[];
  events: EntityEvent[];
  alerts: Alert[];
}

export function getUserUpload(): UserUpload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as UserUpload) : null;
  } catch {
    return null;
  }
}

export function saveUserUpload(upload: UserUpload): { ok: true } | { ok: false; error: string } {
  if (typeof window === "undefined") return { ok: false, error: "no window" };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(upload));
    return { ok: true };
  } catch (e: any) {
    // most likely QuotaExceededError - a long/high-res clip's thumbnails can
    // exceed localStorage's ~5-10MB per-origin limit
    return { ok: false, error: e?.message ?? "storage quota exceeded" };
  }
}

export function clearUserUpload(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
}
