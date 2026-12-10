"""
The authored "ground truth" world for one day of docked-drone patrols.

This is the simulation designer's job (mine), separate from the perception job
(Gemini's) and the judgment job (the deterministic rule engine's). Each frame
entry below is an *observable fact* - what a camera would have seen - written
without any verdict attached ("loitering", "suspicious", etc). Gemini converts
each entry (image or text seed) into structured fields; alert_rules.py decides,
independently, whether those fields cross a threshold worth flagging. Patrol 4
is backed by a real downloaded video clip instead of an authored text seed, to
prove the same structuring step works on genuine pixels.

Property: a single-family home with a dock-mounted drone. Zones are fixed
patrol waypoints around the property, not a continuous flight path - this
matches how a real docked security drone runs (short scheduled sorties plus
event-triggered launches), not 24/7 flight.
"""

PROPERTY = {
    "name": "Meadowview Residence",
    "home_lat": 19.1197,
    "home_lon": 72.9052,
    "date": "2026-12-09",
}

# P8 and P9 patrol past midnight, so their timestamps belong to the next day.
_NEXT_DAY_PATROLS = {"P8", "P9"}
NEXT_DAY = "2026-12-10"


def date_for_patrol(patrol_id: str) -> str:
    return NEXT_DAY if patrol_id in _NEXT_DAY_PATROLS else PROPERTY["date"]

ZONES = {
    "main_gate": {"offset": (0.00015, -0.0002), "patrol_alt_m": 12},
    "driveway": {"offset": (0.00010, -0.00015), "patrol_alt_m": 10},
    "garage": {"offset": (0.00005, -0.00010), "patrol_alt_m": 8},
    "front_porch": {"offset": (0.00002, -0.00005), "patrol_alt_m": 9},
    "backyard": {"offset": (-0.00015, 0.00010), "patrol_alt_m": 18},
    "perimeter_east": {"offset": (0.00025, 0.00020), "patrol_alt_m": 22},
    "perimeter_west": {"offset": (-0.00025, -0.00020), "patrol_alt_m": 22},
}

KNOWN_VEHICLES = [
    {"description": "blue Ford F150 pickup truck", "category": "vehicle", "note": "resident's truck, seen regularly"},
]

# Each patrol = one short drone sortie. `frames` are moments within the sortie.
# source: "synthetic" (text seed, processed by Gemini text) or "real_video"
# (processed by Gemini vision on extracted frames from pipeline/data/raw_video.mp4).
PATROLS = [
    {
        "patrol_id": "P1",
        "trigger": "scheduled",
        "zones": ["backyard", "perimeter_east", "perimeter_west"],
        "frames": [
            {"time": "06:05:00", "zone": "backyard", "source": "synthetic",
             "seed": "Empty backyard lawn, dew visible on grass, dawn light, no people or vehicles."},
            {"time": "06:05:45", "zone": "perimeter_east", "source": "synthetic",
             "seed": "Perimeter fence line looks intact, no persons present, a cat briefly crosses the lawn."},
            {"time": "06:06:30", "zone": "perimeter_west", "source": "synthetic",
             "seed": "Quiet, sprinklers running on the lawn, no people or vehicles visible."},
        ],
    },
    {
        "patrol_id": "P2",
        "trigger": "scheduled",
        "zones": ["main_gate", "driveway"],
        "frames": [
            {"time": "09:10:00", "zone": "main_gate", "source": "synthetic",
             "seed": "Main gate closed, driveway beyond it is empty, no vehicles present."},
            {"time": "09:15:30", "zone": "driveway", "source": "synthetic",
             "seed": "A blue Ford F150 pickup truck pulls into the driveway and parks near the garage. Driver stays in the cab briefly."},
            {"time": "09:17:00", "zone": "driveway", "source": "synthetic",
             "seed": "A delivery person in a brown uniform gets out of the blue Ford F150, carries a package to the front porch, and rings the doorbell."},
            {"time": "09:20:15", "zone": "driveway", "source": "synthetic",
             "seed": "The blue Ford F150 pickup truck reverses out of the driveway and departs through the main gate."},
        ],
    },
    {
        "patrol_id": "P3",
        "trigger": "scheduled",
        "zones": ["front_porch", "backyard"],
        "frames": [
            {"time": "12:00:00", "zone": "front_porch", "source": "synthetic",
             "seed": "A mail carrier on foot approaches the front porch, deposits mail in the mailbox, and leaves on foot. No vehicle involved."},
            {"time": "12:03:30", "zone": "backyard", "source": "synthetic",
             "seed": "A landscaper is in the backyard mowing the lawn with a push mower. One person, routine maintenance activity."},
        ],
    },
    {
        "patrol_id": "P4",
        "trigger": "scheduled",
        "zones": ["garage"],
        "frames": [
            {"time": "14:32:00", "zone": "garage", "source": "real_video", "frame_offset": 60},
            {"time": "14:32:08", "zone": "garage", "source": "real_video", "frame_offset": 240},
            {"time": "14:32:16", "zone": "garage", "source": "real_video", "frame_offset": 420},
            {"time": "14:32:24", "zone": "garage", "source": "real_video", "frame_offset": 600},
            {"time": "14:32:32", "zone": "garage", "source": "real_video", "frame_offset": 780},
            {"time": "14:32:40", "zone": "garage", "source": "real_video", "frame_offset": 960},
            {"time": "14:32:47", "zone": "garage", "source": "real_video", "frame_offset": 1140},
            {"time": "14:32:53", "zone": "garage", "source": "real_video", "frame_offset": 1320},
            {"time": "14:32:58", "zone": "garage", "source": "real_video", "frame_offset": 1400},
        ],
    },
    {
        "patrol_id": "P5",
        "trigger": "scheduled",
        "zones": ["driveway", "main_gate"],
        "frames": [
            {"time": "16:40:10", "zone": "driveway", "source": "synthetic",
             "seed": "The same blue Ford F150 pickup truck returns, pulling into the driveway again and parking near the garage."},
            {"time": "16:45:00", "zone": "driveway", "source": "synthetic",
             "seed": "The driver stands near the truck, loading a toolbox into the truck bed."},
            {"time": "16:50:40", "zone": "main_gate", "source": "synthetic",
             "seed": "The blue Ford F150 pickup truck departs through the main gate, heading out onto the street."},
        ],
    },
    {
        "patrol_id": "P6",
        "trigger": "scheduled",
        "zones": ["front_porch", "main_gate"],
        "frames": [
            {"time": "20:00:00", "zone": "front_porch", "source": "synthetic",
             "seed": "Porch light is on, no activity, front door closed, quiet evening."},
            {"time": "20:03:20", "zone": "main_gate", "source": "synthetic",
             "seed": "Main gate closed and locked, street outside is quiet, one car passes by on the road without stopping."},
        ],
    },
    {
        "patrol_id": "P7",
        "trigger": "motion_triggered",
        "zones": ["perimeter_west"],
        "frames": [
            {"time": "22:35:00", "zone": "perimeter_west", "source": "synthetic",
             "seed": "An unfamiliar dark-colored sedan is parked just outside the perimeter fence, headlights off, engine appears off."},
            {"time": "22:38:40", "zone": "perimeter_west", "source": "synthetic",
             "seed": "Two people get out of the parked sedan and walk toward the perimeter fence line, stopping near the fence."},
            {"time": "22:44:10", "zone": "perimeter_west", "source": "synthetic",
             "seed": "The two people are still standing at the fence line; one appears to be looking over the fence toward the backyard."},
            {"time": "22:47:50", "zone": "perimeter_west", "source": "synthetic",
             "seed": "The two people walk back to the sedan and drive away."},
        ],
    },
    {
        "patrol_id": "P8",
        "trigger": "motion_triggered",
        "zones": ["main_gate"],
        "frames": [
            {"time": "00:10:05", "zone": "main_gate", "source": "synthetic",
             "seed": "A person in a dark hoodie is standing near the main gate, not moving toward the entrance."},
            {"time": "00:15:40", "zone": "main_gate", "source": "synthetic",
             "seed": "The same person in the dark hoodie is still near the main gate, now pacing slowly back and forth."},
            {"time": "00:22:15", "zone": "main_gate", "source": "synthetic",
             "seed": "The person in the dark hoodie remains near the main gate, has not approached or left, appears to be watching the property."},
            {"time": "00:29:50", "zone": "main_gate", "source": "synthetic",
             "seed": "The person in the dark hoodie walks away from the main gate and down the street, out of view."},
        ],
    },
    {
        "patrol_id": "P9",
        "trigger": "scheduled",
        "zones": ["backyard"],
        "low_battery_return": 18,
        "frames": [
            {"time": "03:00:00", "zone": "backyard", "source": "synthetic",
             "seed": "All quiet, no activity visible, yard lit only by a motion-sensor light."},
        ],
    },
]
