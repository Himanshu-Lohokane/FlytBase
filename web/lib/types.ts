export type ObjectCategory = "vehicle" | "person" | "animal" | "other";

export interface DetectedObject {
  category: ObjectCategory;
  subtype: string | null;
  color: string | null;
  make_model_guess: string | null;
}

export interface VlmOutput {
  caption: string;
  objects: DetectedObject[];
  people_count: number;
  vehicle_count: number;
  behavior: string;
  lighting: "day" | "dusk" | "night";
}

export interface Frame {
  frame_id: string;
  patrol_id: string;
  timestamp: string; // ISO, e.g. 2026-12-09T09:15:30
  zone: string;
  source: "real_video" | "synthetic" | "user_upload";
  image_file: string | null;
  // user_upload frames carry their thumbnail inline (a canvas-exported data
  // URL) instead of a file under public/frames - there's no server file to
  // point at for something analyzed live in the browser.
  thumbnail_data_url?: string;
  vlm: VlmOutput;
}

export interface TelemetryPoint {
  patrol_id: string;
  timestamp: string;
  zone: string;
  lat: number;
  lon: number;
  alt_m: number;
  battery_pct: number;
  speed_mps: number;
  heading_deg: number;
}

export interface EventOccurrence {
  enter_time: string;
  exit_time: string;
  zone: string;
  frame_ids: string[];
  duration_minutes: number;
}

export interface EntityEvent {
  event_id: string;
  description: string;
  category: "vehicle" | "person";
  total_occurrences: number;
  first_seen: string;
  last_seen: string;
  occurrences: EventOccurrence[];
}

export type AlertSeverity = "info" | "warning" | "critical";
export type AlertType =
  | "loitering"
  | "suspicious_vehicle"
  | "perimeter_night_activity"
  | "telemetry_safety"
  | "recurrence";

export interface Alert {
  alert_id: string;
  type: AlertType;
  severity: AlertSeverity;
  timestamp: string;
  zone: string;
  message: string;
  recommended_action: string;
  related_frame_ids: string[];
}

export interface DataBundle {
  property: { name: string; home_lat: number; home_lon: number; date: string };
  frames: Frame[];
  telemetry: TelemetryPoint[];
  events: EntityEvent[];
  alerts: Alert[];
  video_summary: string;
  daily_narrative: string;
}
