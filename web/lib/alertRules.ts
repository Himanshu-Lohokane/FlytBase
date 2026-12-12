// The ONE alert-rule implementation, used by both the offline dataset
// builder (full patrol day: zones, telemetry, a known-vehicle allowlist) and
// the live "Analyze Your Video" path (just frames + events, no zones or
// telemetry). Perception only ever reports facts; this module is the only
// place a verdict is made, which is what makes "alert raised at midnight"
// something you can write a unit test against - see web/tests/alertRules.test.ts.
//
// "Night" is read from each frame's own `lighting` classification (produced
// by the same vision/text perception step for every frame, real or
// synthetic), not a wall-clock hour - that keeps severity decisions working
// the same way for the authored patrol day AND an arbitrary uploaded clip
// with no meaningful real-world timestamp.
import type { Alert, AlertSeverity, EntityEvent, Frame, TelemetryPoint } from "./types";
import { parseNaiveAsUtcMs } from "./dateUtil";

// HH:MM for display only - plain string slicing, never a Date object. These
// timestamps are wall-clock strings with no real timezone (see dateUtil.ts);
// round-tripping them through `new Date(...)` just to read out HH:MM was
// exactly the bug that shifted every alert's displayed time by the host
// machine's UTC offset.
function hhmm(isoLike: string): string {
  return isoLike.slice(11, 16);
}

const LOITER_THRESHOLD_DAY_MINUTES = 10;
const LOITER_THRESHOLD_NIGHT_MINUTES = 5;
const LOW_BATTERY_PCT = 20;

export interface AlertContext {
  frames: Frame[];
  events: EntityEvent[];
  telemetry?: TelemetryPoint[];
  knownVehicleDescriptions?: string[];
  perimeterZones?: string[];
  perimeterNightGapMinutes?: number;
  /** alert_id prefix - a dashboard page can merge this function's output
   * from two independent calls (the demo day's alerts + an uploaded video's
   * alerts); without distinct prefixes both would number alerts A001, A002,
   * ... and collide as React keys once merged. */
  idPrefix?: string;
}

type IdGen = () => string;
function makeIdGen(prefix: string): IdGen {
  let seq = 0;
  return () => {
    seq += 1;
    return `${prefix}${String(seq).padStart(3, "0")}`;
  };
}

function occurrenceIsNight(occ: EntityEvent["occurrences"][number], frames: Frame[]): boolean {
  const byId = new Map(frames.map((f) => [f.frame_id, f]));
  return occ.frame_ids.some((id) => byId.get(id)?.vlm.lighting === "night");
}

function isKnownVehicle(description: string, known: string[]): boolean {
  const d = description.toLowerCase();
  return known.some((k) => d.includes(k.toLowerCase()) || k.toLowerCase().includes(d));
}

export function ruleLoitering(events: EntityEvent[], frames: Frame[], nextId: IdGen = makeIdGen("A")): Alert[] {
  const alerts: Alert[] = [];
  for (const e of events) {
    if (e.category !== "person") continue;
    for (const occ of e.occurrences) {
      const night = occurrenceIsNight(occ, frames);
      const threshold = night ? LOITER_THRESHOLD_NIGHT_MINUTES : LOITER_THRESHOLD_DAY_MINUTES;
      if (occ.duration_minutes >= threshold) {
        const severity: AlertSeverity = night ? "critical" : "warning";
        alerts.push({
          alert_id: nextId(),
          type: "loitering",
          severity,
          timestamp: occ.enter_time,
          zone: occ.zone,
          message: `Person loitering near ${occ.zone.replace(/_/g, " ")}, first seen ${hhmm(occ.enter_time)}, still present at ${hhmm(occ.exit_time)} (${occ.duration_minutes.toFixed(0)} min).`,
          recommended_action: severity === "critical"
            ? "Review live feed; consider dispatching notification to resident/security if still present."
            : "Monitor; log for daily review.",
          related_frame_ids: occ.frame_ids,
        });
      }
    }
  }
  return alerts;
}

export function ruleRecurrence(events: EntityEvent[], nextId: IdGen = makeIdGen("A")): Alert[] {
  const alerts: Alert[] = [];
  for (const e of events) {
    if (e.total_occurrences > 1) {
      alerts.push({
        alert_id: nextId(),
        type: "recurrence",
        severity: "info",
        timestamp: e.first_seen,
        zone: e.occurrences[0].zone,
        message: `"${e.description}" (${e.category}) recorded ${e.total_occurrences} separate times.`,
        recommended_action: "No action needed - informational.",
        related_frame_ids: e.occurrences.flatMap((o) => o.frame_ids),
      });
    }
  }
  return alerts;
}

export function ruleSuspiciousVehicle(events: EntityEvent[], knownVehicleDescriptions: string[], perimeterZones: string[], frames: Frame[], nextId: IdGen = makeIdGen("A")): Alert[] {
  if (!perimeterZones.length) return [];
  const alerts: Alert[] = [];
  for (const e of events) {
    if (e.category !== "vehicle" || isKnownVehicle(e.description, knownVehicleDescriptions)) continue;
    for (const occ of e.occurrences) {
      if (perimeterZones.includes(occ.zone) && occurrenceIsNight(occ, frames)) {
        alerts.push({
          alert_id: nextId(),
          type: "suspicious_vehicle",
          severity: "critical",
          timestamp: occ.enter_time,
          zone: occ.zone,
          message: `Unrecognized vehicle (${e.description}) near ${occ.zone.replace(/_/g, " ")} after hours, ${hhmm(occ.enter_time)}-${hhmm(occ.exit_time)}.`,
          recommended_action: "Flag for security review; cross-check against visitor/vehicle allowlist.",
          related_frame_ids: occ.frame_ids,
        });
      }
    }
  }
  return alerts;
}

export function rulePerimeterNightActivity(frames: Frame[], perimeterZones: string[], maxGapMinutes = 20, nextId: IdGen = makeIdGen("A")): Alert[] {
  if (!perimeterZones.length) return [];
  const alerts: Alert[] = [];
  const byZone = new Map<string, Frame[]>();
  for (const f of frames) {
    if (!perimeterZones.includes(f.zone)) continue;
    if (f.vlm.lighting !== "night" || f.vlm.people_count < 1) continue;
    if (!byZone.has(f.zone)) byZone.set(f.zone, []);
    byZone.get(f.zone)!.push(f);
  }
  for (const [zone, zframes] of byZone) {
    zframes.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    let cluster: Frame[] = [];
    const clusters: Frame[][] = [];
    for (const f of zframes) {
      if (cluster.length) {
        const gapMin = (parseNaiveAsUtcMs(f.timestamp) - parseNaiveAsUtcMs(cluster.at(-1)!.timestamp)) / 60000;
        if (gapMin > maxGapMinutes) {
          clusters.push(cluster);
          cluster = [];
        }
      }
      cluster.push(f);
    }
    if (cluster.length) clusters.push(cluster);

    for (const c of clusters) {
      const maxPeople = Math.max(...c.map((f) => f.vlm.people_count));
      alerts.push({
        alert_id: nextId(),
        type: "perimeter_night_activity",
        severity: maxPeople > 1 ? "critical" : "warning",
        timestamp: c[0].timestamp,
        zone,
        message: `${maxPeople} unidentified person(s) near ${zone.replace(/_/g, " ")} at night, ${hhmm(c[0].timestamp)}-${hhmm(c.at(-1)!.timestamp)}.`,
        recommended_action: "Review footage immediately; this is a perimeter zone with no scheduled visitor activity.",
        related_frame_ids: c.map((f) => f.frame_id),
      });
    }
  }
  return alerts;
}

export function ruleTelemetrySafety(telemetry: TelemetryPoint[] | undefined, nextId: IdGen = makeIdGen("A")): Alert[] {
  if (!telemetry?.length) return [];
  const alerts: Alert[] = [];
  const byPatrol = new Map<string, TelemetryPoint[]>();
  for (const t of telemetry) {
    if (!byPatrol.has(t.patrol_id)) byPatrol.set(t.patrol_id, []);
    byPatrol.get(t.patrol_id)!.push(t);
  }
  for (const [patrolId, points] of byPatrol) {
    points.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    const last = points.at(-1)!;
    if (last.battery_pct <= LOW_BATTERY_PCT) {
      alerts.push({
        alert_id: nextId(),
        type: "telemetry_safety",
        severity: "warning",
        timestamp: last.timestamp,
        zone: last.zone,
        message: `Drone returned from patrol ${patrolId} with low battery (${last.battery_pct.toFixed(0)}%).`,
        recommended_action: "Inspect battery health; consider shortening or rescheduling the next patrol.",
        related_frame_ids: [],
      });
    }
  }
  return alerts;
}

export function buildAllAlerts(ctx: AlertContext): Alert[] {
  const nextId = makeIdGen(ctx.idPrefix ?? "A");
  const perimeterZones = ctx.perimeterZones ?? [];
  const known = ctx.knownVehicleDescriptions ?? [];
  const alerts = [
    ...ruleLoitering(ctx.events, ctx.frames, nextId),
    ...ruleSuspiciousVehicle(ctx.events, known, perimeterZones, ctx.frames, nextId),
    ...rulePerimeterNightActivity(ctx.frames, perimeterZones, ctx.perimeterNightGapMinutes, nextId),
    ...ruleTelemetrySafety(ctx.telemetry, nextId),
    ...ruleRecurrence(ctx.events, nextId),
  ];
  alerts.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return alerts;
}
