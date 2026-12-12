// Entity-level event aggregation: turns repeated frame-level sightings of
// the same vehicle/person into one event with enter/exit occurrences, e.g.
// "blue Ford F150 pickup truck" -> 2 occurrences today. The ONE
// implementation, used by both the offline dataset builder (multi-zone
// patrol day) and the live "Analyze Your Video" path (single camera, no
// zones) - see buildEvents' `zoneIsInformative` option for why the same
// algorithm needs that one knob rather than being two separate functions.
//
// Entity identity here is inferred from two weak signals - zone continuity
// and text-description similarity - not a real re-identification embedding.
// That's a known limitation (see REPORT.md, "Next steps"): it works for this
// scenario because within any short time window the data never has two
// *different* same-category entities both changing zone and changing
// description at once.
import type { EntityEvent, EventOccurrence, Frame } from "./types";
import { parseNaiveAsUtcMs, formatUtcMsAsNaiveIso } from "./dateUtil";

function tokens(desc: string): Set<string> {
  return new Set(
    desc
      .toLowerCase()
      // "F-150" and "F150" must tokenize identically - strip punctuation
      // (not just commas) before splitting, so a hyphen the model adds or
      // drops between runs doesn't fragment one entity into two.
      .replace(/[^a-z0-9]+/g, " ")
      .split(/\s+/)
      .filter((w) => w && !["a", "the", "in", "near"].includes(w))
  );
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

export interface BuildEventsOptions {
  /** Multi-zone patrol data can trust "same zone" as a continuity signal
   * even when wording drifts frame to frame (e.g. a sedan's color is
   * mentioned once, then dropped) - true for the offline patrol day. A
   * single uploaded clip has exactly one camera, so that signal carries no
   * information and using it would wrongly merge two different people who
   * happen to appear back to back - false for the live analyzer. */
  zoneIsInformative?: boolean;
  /** How long a gap can be before two sightings are assumed unrelated. */
  continuityGapMinutes?: number;
  /** event_id prefix - needed because a dashboard page can merge this
   * function's output from two independent calls (the demo day's events +
   * an uploaded video's events); without distinct prefixes both would
   * number their events E1, E2, ... and collide as React keys once merged. */
  idPrefix?: string;
}

export function buildEvents(frames: Frame[], opts: BuildEventsOptions = {}): EntityEvent[] {
  const zoneIsInformative = opts.zoneIsInformative ?? true;
  const gapMs = (opts.continuityGapMinutes ?? 15) * 60_000;
  const idPrefix = opts.idPrefix ?? "E";

  type Sighting = { description: string; category: "vehicle" | "person"; t: number; zone: string; frameId: string };
  const sightings: Sighting[] = [];
  for (const f of frames) {
    const t = parseNaiveAsUtcMs(f.timestamp);
    for (const o of f.vlm.objects) {
      if (o.category !== "vehicle" && o.category !== "person") continue;
      sightings.push({ description: describe(o), category: o.category, t, zone: f.zone, frameId: f.frame_id });
    }
  }
  sightings.sort((a, b) => a.t - b.t);

  // Stage A: continuity -> finalized occurrences, still grouped per category
  type Active = { category: "vehicle" | "person"; start: number; last: number; zone: string; frameIds: string[]; bestDescription: string };
  const active: Record<string, Active> = {};
  const occurrences: Active[] = [];

  function close(cat: string) {
    occurrences.push(active[cat]);
    delete active[cat];
  }

  for (const s of sightings) {
    const a = active[s.category];
    if (a) {
      const gapMs2 = s.t - a.last;
      const sameZone = zoneIsInformative && s.zone === a.zone;
      if (gapMs2 <= gapMs && (sameZone || similar(s.description, a.bestDescription))) {
        a.last = s.t;
        a.zone = s.zone;
        a.frameIds.push(s.frameId);
        if (s.description.length > a.bestDescription.length) a.bestDescription = s.description;
        continue;
      }
      close(s.category);
    }
    active[s.category] = { category: s.category, start: s.t, last: s.t, zone: s.zone, frameIds: [s.frameId], bestDescription: s.description };
  }
  for (const cat of Object.keys(active)) close(cat);

  // Stage B: recurrence -> group occurrences into events by description similarity
  const events: EntityEvent[] = [];
  for (const occ of occurrences.sort((a, b) => a.start - b.start)) {
    const match = events.find((e) => e.category === occ.category && similar(e.description, occ.bestDescription));
    const record: EventOccurrence = {
      enter_time: formatUtcMsAsNaiveIso(occ.start),
      exit_time: formatUtcMsAsNaiveIso(occ.last),
      zone: occ.zone,
      frame_ids: occ.frameIds,
      duration_minutes: Math.round(((occ.last - occ.start) / 60000) * 10) / 10,
    };
    if (match) {
      match.occurrences.push(record);
      if (occ.bestDescription.length > match.description.length) match.description = occ.bestDescription;
    } else {
      events.push({
        event_id: `${idPrefix}${events.length + 1}`,
        description: occ.bestDescription,
        category: occ.category,
        total_occurrences: 0,
        first_seen: record.enter_time,
        last_seen: record.exit_time,
        occurrences: [record],
      });
    }
  }
  for (const e of events) {
    e.occurrences.sort((a, b) => a.enter_time.localeCompare(b.enter_time));
    e.total_occurrences = e.occurrences.length;
    e.first_seen = e.occurrences[0].enter_time;
    e.last_seen = e.occurrences.at(-1)!.exit_time;
  }
  events.sort((a, b) => a.first_seen.localeCompare(b.first_seen));
  return events;
}
