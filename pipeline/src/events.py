"""
Entity-level event aggregation: turns repeated frame-level sightings of the
same vehicle/person into a single event with enter/exit occurrences, e.g.
"blue Ford F150 pickup truck" -> 2 occurrences today.

Entity identity here is inferred from two weak signals - zone continuity and
text-description overlap - not a real re-identification embedding. That's a
known limitation (see report, "Next steps"): it works for this scenario
because within any short time window the data never has two *different*
same-category entities both changing zone and changing description at once.
A production system would replace this with appearance-embedding re-ID.

Two-stage algorithm:
  Stage A (continuity): walk sightings in time order; a sighting extends the
  currently-open occurrence of the same category if it's within the gap
  threshold AND (same zone OR similar description) - e.g. a vehicle moving
  from the driveway to the main gate keeps the same occurrence because the
  description didn't change, but a mail carrier followed moments later by an
  unrelated landscaper in a different zone does not get merged, because
  neither signal matches.
  Stage B (recurrence): occurrences with similar descriptions, however far
  apart in time, are grouped into the same event - this is what turns two
  separate drop-offs by the same truck into "seen 2x today".
"""
from datetime import datetime

MAX_GAP_MINUTES = 15


def _entity_key(obj: dict) -> str:
    return "|".join([
        obj.get("category", "other"),
        (obj.get("subtype") or "").strip().lower(),
        (obj.get("color") or "").strip().lower(),
    ])


def _description(obj: dict) -> str:
    parts = []
    if obj.get("color"):
        parts.append(obj["color"])
    if obj.get("make_model_guess"):
        parts.append(obj["make_model_guess"])
    elif obj.get("subtype"):
        parts.append(obj["subtype"])
    return " ".join(parts).strip() or obj.get("subtype") or obj.get("category")


def _tokens(desc: str) -> set:
    return set(w for w in desc.lower().replace(",", " ").split() if w not in ("a", "the", "in", "near"))


def _similar(d1: str, d2: str, threshold: float = 0.6) -> bool:
    """Jaccard (intersection/union), not overlap/min - a bare 'sedan' must not
    trivially match everything containing the word 'sedan'; it needs to
    account for a large share of *both* descriptions' distinguishing tokens."""
    t1, t2 = _tokens(d1), _tokens(d2)
    if not t1 or not t2:
        return False
    jaccard = len(t1 & t2) / len(t1 | t2)
    return jaccard >= threshold


def build_events(frames: list) -> list:
    """frames: list of dicts with frame_id, timestamp (ISO 'YYYY-MM-DDTHH:MM:SS'), zone, vlm."""
    sightings = []
    for frame in frames:
        ts = datetime.fromisoformat(frame["timestamp"])
        for obj in frame["vlm"].get("objects", []):
            if obj.get("category") not in ("vehicle", "person"):
                continue
            sightings.append({
                "description": _description(obj),
                "category": obj["category"],
                "time": ts,
                "zone": frame["zone"],
                "frame_id": frame["frame_id"],
            })
    sightings.sort(key=lambda s: s["time"])

    # Stage A: continuity -> finalized occurrences (still grouped per category)
    active = {}  # category -> open occurrence
    occurrences = []  # finalized, each tagged with its category

    def close(cat):
        occ = active.pop(cat)
        occurrences.append(occ)

    for s in sightings:
        cat = s["category"]
        a = active.get(cat)
        if a is not None:
            gap_min = (s["time"] - a["last"]).total_seconds() / 60
            same_zone = s["zone"] == a["zone"]
            similar_desc = _similar(s["description"], a["best_description"])
            if gap_min <= MAX_GAP_MINUTES and (same_zone or similar_desc):
                a["last"] = s["time"]
                a["zone"] = s["zone"]
                a["frame_ids"].append(s["frame_id"])
                if len(s["description"]) > len(a["best_description"]):
                    a["best_description"] = s["description"]
                continue
            close(cat)
        active[cat] = {
            "category": cat, "zone": s["zone"], "start": s["time"], "last": s["time"],
            "frame_ids": [s["frame_id"]], "best_description": s["description"],
        }
    for cat in list(active.keys()):
        close(cat)

    for occ in occurrences:
        occ["duration_minutes"] = round((occ["last"] - occ["start"]).total_seconds() / 60, 1)

    # Stage B: recurrence -> group occurrences into events by description similarity
    events = []
    for occ in sorted(occurrences, key=lambda o: o["start"]):
        match = next(
            (e for e in events if e["category"] == occ["category"] and _similar(e["description"], occ["best_description"])),
            None,
        )
        occ_record = {
            "enter_time": occ["start"].isoformat(),
            "exit_time": occ["last"].isoformat(),
            "zone": occ["zone"],
            "frame_ids": occ["frame_ids"],
            "duration_minutes": occ["duration_minutes"],
        }
        if match:
            match["occurrences"].append(occ_record)
            if len(occ["best_description"]) > len(match["description"]):
                match["description"] = occ["best_description"]
        else:
            events.append({
                "event_id": f"E{len(events) + 1:03d}",
                "description": occ["best_description"],
                "category": occ["category"],
                "occurrences": [occ_record],
            })

    for e in events:
        occs = sorted(e["occurrences"], key=lambda o: o["enter_time"])
        e["occurrences"] = occs
        e["total_occurrences"] = len(occs)
        e["first_seen"] = occs[0]["enter_time"]
        e["last_seen"] = occs[-1]["exit_time"]
    events.sort(key=lambda e: e["first_seen"])
    return events
