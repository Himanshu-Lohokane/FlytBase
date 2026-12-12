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

export function saveUserUpload(
  upload: UserUpload
): { ok: true; thumbnailsDropped: boolean } | { ok: false; error: string } {
  if (typeof window === "undefined") return { ok: false, error: "no window" };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(upload));
    return { ok: true, thumbnailsDropped: false };
  } catch {
    // most likely QuotaExceededError - a long/high-res clip's base64
    // thumbnails can exceed localStorage's ~5-10MB per-origin limit. The
    // captions/objects/events/alerts are what Events/Alerts/Ask the Agent
    // actually need, so retry without the image bytes rather than losing
    // the whole analysis over a storage quota on thumbnails alone.
    try {
      const withoutThumbnails: UserUpload = {
        ...upload,
        frames: upload.frames.map((f) => ({ ...f, thumbnail_data_url: undefined })),
      };
      window.localStorage.setItem(KEY, JSON.stringify(withoutThumbnails));
      return { ok: true, thumbnailsDropped: true };
    } catch (e2: any) {
      return { ok: false, error: e2?.message ?? "storage quota exceeded" };
    }
  }
}

export function clearUserUpload(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
}
