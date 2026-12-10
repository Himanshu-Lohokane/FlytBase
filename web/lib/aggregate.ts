// Lightweight TS port of pipeline/src/events.py + alert_rules.py, scoped down
// for a single uploaded video with no zones (one camera, one short clip) -
// used only by the live "Analyze Your Video" path. The offline pipeline's
// Python version is the one actually covered by the test suite; this mirrors
// its approach (description-similarity entity grouping, duration-based
// loitering) rather than duplicating its exact rule set.
import type { VlmOutput } from "./perception";

export interface AnalyzedFrame {
  index: number;
  timestampSeconds: number;
  vlm: VlmOutput;
}

export interface EntityOccurrence {
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
  frameIndexes: number[];
}

export interface Entity {
  description: string;
  category: "vehicle" | "person";
  occurrences: EntityOccurrence[];
}

export interface LiveAlert {
  severity: "info" | "warning" | "critical";
  message: string;
}

const GAP_TOLERANCE_SECONDS = 20;

function tokens(desc: string): Set<string> {
  return new Set(desc.toLowerCase().replace(/,/g, " ").split(/\s+/).filter((w) => w && !["a", "the", "in", "near"].includes(w)));
}

function similar(a: string, b: string, threshold = 0.6): boolean {
  const t1 = tokens(a), t2 = tokens(b);
  if (!t1.size || !t2.size) return false;
  const intersection = [...t1].filter((x) => t2.has(x)).length;
  const union = new Set([...t1, ...t2]).size;
  return intersection / union >= threshold;
}

function describe(o: { color: string | null; make_model_guess: string | null; subtype: string | null; category: string }): string {
  const parts = [o.color, o.make_model_guess ?? o.subtype].filter(Boolean);
  return parts.join(" ").trim() || o.subtype || o.category;
}

export function buildEntities(frames: AnalyzedFrame[]): Entity[] {
  type Sighting = { description: string; category: "vehicle" | "person"; t: number; frameIndex: number };
  const sightings: Sighting[] = [];
  for (const f of frames) {
    for (const o of f.vlm.objects) {
      if (o.category !== "vehicle" && o.category !== "person") continue;
      sightings.push({ description: describe(o), category: o.category, t: f.timestampSeconds, frameIndex: f.index });
    }
  }
  sightings.sort((a, b) => a.t - b.t);

  type Active = { category: string; start: number; last: number; frameIndexes: number[]; bestDescription: string };
  const active: Record<string, Active> = {};
  const occurrences: Active[] = [];

  function close(cat: string) {
    occurrences.push(active[cat]);
    delete active[cat];
  }

  for (const s of sightings) {
    const a = active[s.category];
    if (a && s.t - a.last <= GAP_TOLERANCE_SECONDS && similar(s.description, a.bestDescription)) {
      a.last = s.t;
      a.frameIndexes.push(s.frameIndex);
      if (s.description.length > a.bestDescription.length) a.bestDescription = s.description;
      continue;
    }
    if (a) close(s.category);
    active[s.category] = { category: s.category, start: s.t, last: s.t, frameIndexes: [s.frameIndex], bestDescription: s.description };
  }
  for (const cat of Object.keys(active)) close(cat);

  const entities: Entity[] = [];
  for (const occ of occurrences.sort((a, b) => a.start - b.start)) {
    const match = entities.find((e) => e.category === occ.category && similar(e.description, occ.bestDescription));
    const record: EntityOccurrence = {
      startSeconds: occ.start,
      endSeconds: occ.last,
      durationSeconds: occ.last - occ.start,
      frameIndexes: occ.frameIndexes,
    };
    if (match) {
      match.occurrences.push(record);
      if (occ.bestDescription.length > match.description.length) match.description = occ.bestDescription;
    } else {
      entities.push({ description: occ.bestDescription, category: occ.category as "vehicle" | "person", occurrences: [record] });
    }
  }
  return entities;
}

const LOITER_THRESHOLD_SECONDS = 15;

export function buildLiveAlerts(entities: Entity[], frames: AnalyzedFrame[]): LiveAlert[] {
  const alerts: LiveAlert[] = [];
  const anyNight = frames.some((f) => f.vlm.lighting === "night");

  for (const e of entities) {
    if (e.category !== "person") continue;
    for (const occ of e.occurrences) {
      if (occ.durationSeconds >= LOITER_THRESHOLD_SECONDS) {
        alerts.push({
          severity: anyNight ? "critical" : "warning",
          message: `Possible loitering: "${e.description}" present continuously for ${occ.durationSeconds.toFixed(0)}s (${occ.startSeconds.toFixed(0)}s–${occ.endSeconds.toFixed(0)}s into the clip).`,
        });
      }
    }
    if (e.occurrences.length > 1) {
      alerts.push({
        severity: "info",
        message: `"${e.description}" appears ${e.occurrences.length} separate times in this clip.`,
      });
    }
  }
  for (const e of entities) {
    if (e.category === "vehicle" && e.occurrences.length > 1) {
      alerts.push({
        severity: "info",
        message: `"${e.description}" appears ${e.occurrences.length} separate times in this clip.`,
      });
    }
  }
  return alerts;
}
