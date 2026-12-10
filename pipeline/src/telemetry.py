"""Simulated drone telemetry, aligned to the same timestamps as the frames."""
import random
from .scenario import PROPERTY, ZONES, date_for_patrol

random.seed(7)  # deterministic simulated telemetry across pipeline runs


def build_telemetry(patrols):
    """Returns a flat list of telemetry points, one per frame (+ a dock/return point per patrol)."""
    points = []
    battery = 100
    for patrol in patrols:
        frames = patrol["frames"]
        if not frames:
            continue
        date = date_for_patrol(patrol["patrol_id"])
        n = len(frames)
        battery_start = battery
        battery_end = patrol.get("low_battery_return", max(battery_start - random.randint(4, 9), 15))
        for i, frame in enumerate(frames):
            zone_cfg = ZONES[frame["zone"]]
            lat = PROPERTY["home_lat"] + zone_cfg["offset"][0] + random.uniform(-0.00002, 0.00002)
            lon = PROPERTY["home_lon"] + zone_cfg["offset"][1] + random.uniform(-0.00002, 0.00002)
            alt = zone_cfg["patrol_alt_m"] + random.uniform(-1.5, 1.5)
            frac = (i / (n - 1)) if n > 1 else 1.0
            batt = round(battery_start - frac * (battery_start - battery_end), 1)
            points.append({
                "patrol_id": patrol["patrol_id"],
                "timestamp": f"{date}T{frame['time']}",
                "zone": frame["zone"],
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "alt_m": round(alt, 1),
                "battery_pct": batt,
                "speed_mps": round(random.uniform(0.5, 4.0), 1),
                "heading_deg": random.randint(0, 359),
            })
        battery = battery_end
    return points
