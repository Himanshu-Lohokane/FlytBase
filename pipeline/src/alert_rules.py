"""
Deterministic alert rules over structured perception output (frames + events +
telemetry). Perception (Gemini) only reports facts; these functions are the
only place that decides something is alert-worthy. Kept as plain Python so
each rule is independently unit-testable and auditable - no LLM call sits on
the safety-critical path.
"""
from datetime import datetime, timedelta
from .scenario import KNOWN_VEHICLES

NIGHT_START_HOUR = 20  # 20:00
NIGHT_END_HOUR = 6     # 06:00
LOITER_THRESHOLD_DAY_MIN = 10
LOITER_THRESHOLD_NIGHT_MIN = 5
PERIMETER_ZONES = ("perimeter_east", "perimeter_west")
LOW_BATTERY_PCT = 20

_alert_seq = 0


def _is_night(dt: datetime) -> bool:
    return dt.hour >= NIGHT_START_HOUR or dt.hour < NIGHT_END_HOUR


def _next_id():
    global _alert_seq
    _alert_seq += 1
    return f"A{_alert_seq:03d}"


def _is_known_vehicle(description: str) -> bool:
    desc = description.lower()
    return any(kv["description"].lower() in desc or desc in kv["description"].lower() for kv in KNOWN_VEHICLES)


def rule_loitering(events: list) -> list:
    alerts = []
    for ev in events:
        if ev["category"] != "person":
            continue
        for occ in ev["occurrences"]:
            start = datetime.fromisoformat(occ["enter_time"])
            end = datetime.fromisoformat(occ["exit_time"])
            threshold = LOITER_THRESHOLD_NIGHT_MIN if _is_night(start) else LOITER_THRESHOLD_DAY_MIN
            if occ["duration_minutes"] >= threshold:
                severity = "critical" if _is_night(start) else "warning"
                alerts.append({
                    "alert_id": _next_id(),
                    "type": "loitering",
                    "severity": severity,
                    "timestamp": occ["enter_time"],
                    "zone": occ["zone"],
                    "message": (
                        f"Person loitering near {occ['zone'].replace('_', ' ')}, "
                        f"first seen {start.strftime('%H:%M')}, still present at {end.strftime('%H:%M')} "
                        f"({occ['duration_minutes']:.0f} min)."
                    ),
                    "recommended_action": "Review live feed; consider dispatching notification to resident/security if still present."
                    if severity == "critical" else "Monitor; log for daily review.",
                    "related_frame_ids": occ["frame_ids"],
                })
    return alerts


def rule_suspicious_vehicle(events: list) -> list:
    alerts = []
    for ev in events:
        if ev["category"] != "vehicle" or _is_known_vehicle(ev["description"]):
            continue
        for occ in ev["occurrences"]:
            start = datetime.fromisoformat(occ["enter_time"])
            if occ["zone"] in PERIMETER_ZONES and _is_night(start):
                alerts.append({
                    "alert_id": _next_id(),
                    "type": "suspicious_vehicle",
                    "severity": "critical",
                    "timestamp": occ["enter_time"],
                    "zone": occ["zone"],
                    "message": (
                        f"Unrecognized vehicle ({ev['description']}) near {occ['zone'].replace('_', ' ')} "
                        f"after hours, {start.strftime('%H:%M')}-{datetime.fromisoformat(occ['exit_time']).strftime('%H:%M')}."
                    ),
                    "recommended_action": "Flag for security review; cross-check against visitor/vehicle allowlist.",
                    "related_frame_ids": occ["frame_ids"],
                })
    return alerts


def rule_perimeter_night_activity(frames: list, max_gap_minutes: int = 20) -> list:
    """Clusters consecutive frames in perimeter zones at night with any person
    present into one alert per cluster - catches group/person activity even
    when no single entity's occurrence alone crosses the loitering threshold."""
    alerts = []
    by_zone = {}
    for f in frames:
        if f["zone"] not in PERIMETER_ZONES:
            continue
        if f["vlm"]["lighting"] != "night" or f["vlm"]["people_count"] < 1:
            continue
        by_zone.setdefault(f["zone"], []).append(f)

    for zone, zframes in by_zone.items():
        zframes.sort(key=lambda f: f["timestamp"])
        cluster = []
        clusters = []
        for f in zframes:
            ts = datetime.fromisoformat(f["timestamp"])
            if cluster and (ts - datetime.fromisoformat(cluster[-1]["timestamp"])).total_seconds() / 60 > max_gap_minutes:
                clusters.append(cluster)
                cluster = []
            cluster.append(f)
        if cluster:
            clusters.append(cluster)

        for c in clusters:
            start = datetime.fromisoformat(c[0]["timestamp"])
            end = datetime.fromisoformat(c[-1]["timestamp"])
            max_people = max(f["vlm"]["people_count"] for f in c)
            alerts.append({
                "alert_id": _next_id(),
                "type": "perimeter_night_activity",
                "severity": "critical" if max_people > 1 else "warning",
                "timestamp": c[0]["timestamp"],
                "zone": zone,
                "message": (
                    f"{max_people} unidentified person(s) near {zone.replace('_', ' ')} at night, "
                    f"{start.strftime('%H:%M')}-{end.strftime('%H:%M')}."
                ),
                "recommended_action": "Review footage immediately; this is a perimeter zone with no scheduled visitor activity.",
                "related_frame_ids": [f["frame_id"] for f in c],
            })
    return alerts


def rule_telemetry_safety(telemetry: list) -> list:
    alerts = []
    by_patrol = {}
    for t in telemetry:
        by_patrol.setdefault(t["patrol_id"], []).append(t)
    for patrol_id, points in by_patrol.items():
        points.sort(key=lambda p: p["timestamp"])
        last = points[-1]
        if last["battery_pct"] <= LOW_BATTERY_PCT:
            alerts.append({
                "alert_id": _next_id(),
                "type": "telemetry_safety",
                "severity": "warning",
                "timestamp": last["timestamp"],
                "zone": last["zone"],
                "message": (
                    f"Drone returned from patrol {patrol_id} with low battery "
                    f"({last['battery_pct']:.0f}%)."
                ),
                "recommended_action": "Inspect battery health; consider shortening or rescheduling the next patrol.",
                "related_frame_ids": [],
            })
    return alerts


def build_all_alerts(frames: list, events: list, telemetry: list) -> list:
    global _alert_seq
    _alert_seq = 0
    alerts = []
    alerts += rule_loitering(events)
    alerts += rule_suspicious_vehicle(events)
    alerts += rule_perimeter_night_activity(frames)
    alerts += rule_telemetry_safety(telemetry)
    alerts.sort(key=lambda a: a["timestamp"])
    return alerts
