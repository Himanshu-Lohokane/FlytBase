// Shared merge helpers: every dashboard page calls these so "I uploaded a
// video" and "the demo day's data" combine the same way everywhere, instead
// of each page inventing its own merge logic.
import type { Alert, EntityEvent, Frame } from "./types";
import type { UserUpload } from "./localStore";

export function mergeFrames(serverFrames: Frame[], upload: UserUpload | null): Frame[] {
  return upload ? [...serverFrames, ...upload.frames] : serverFrames;
}

export function mergeEvents(serverEvents: EntityEvent[], upload: UserUpload | null): EntityEvent[] {
  return upload ? [...serverEvents, ...upload.events] : serverEvents;
}

export function mergeAlerts(serverAlerts: Alert[], upload: UserUpload | null): Alert[] {
  return upload ? [...serverAlerts, ...upload.alerts] : serverAlerts;
}
