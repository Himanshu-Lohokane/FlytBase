"""
The perception step: turn one observation (a real frame image, or a synthetic
text seed standing in for one) into the same structured schema either way.

Deliberately does NOT ask the model to decide "is this suspicious" - it only
asks it to describe what's observable. Judgment is the rule engine's job
(alert_rules.py), kept separate so it stays deterministic and testable.
"""
import time
from . import gemini_client as gc

SYSTEM_INSTRUCTION = """You are the perception module of a drone security-monitoring system.
You are given one observation from a fixed patrol camera: either a real image, or a short
text description standing in for one. Extract ONLY what is observable. Do not speculate about
intent, and do not label anything as "suspicious" or "an alert" - that judgment happens elsewhere.
Always respond with a single JSON object, no markdown fences, matching exactly this shape:

{
  "caption": "one plain sentence describing the scene, in the style of a security log entry",
  "objects": [
    {"category": "vehicle|person|animal|other",
     "subtype": "for vehicles: body type e.g. 'pickup truck', 'sedan'. for people: a short role/appearance descriptor you can observe, e.g. 'delivery courier in brown uniform', 'person in dark hoodie', 'landscaper', 'mail carrier' - NOT just 'adult'",
     "color": "string or null",
     "make_model_guess": "string or null"}
  ],
  "people_count": 0,
  "vehicle_count": 0,
  "behavior": "short phrase on what any people/vehicles are doing, e.g. 'parking', 'standing still', 'walking away'",
  "lighting": "day|dusk|night"
}"""


def _prompt_for_text(zone: str, time_str: str, seed: str) -> str:
    return (
        f"Zone: {zone}\nTime: {time_str}\n"
        f"Observation (reported by the patrol log, treat as ground truth of what the camera saw): {seed}\n\n"
        "Produce the JSON object described in your instructions."
    )


def _prompt_for_image(zone: str, time_str: str) -> str:
    return (
        f"Zone: {zone}\nTime: {time_str}\n"
        "This image is one frame from the patrol camera. Produce the JSON object described in your instructions."
    )


def perceive_frame(frame: dict) -> dict:
    """frame has keys: time, zone, source, and either `seed` or `image_path`."""
    if frame["source"] == "real_video":
        raw = gc.analyze_image(frame["image_path"], _prompt_for_image(frame["zone"], frame["time"]), SYSTEM_INSTRUCTION)
    else:
        raw = gc.generate_text(_prompt_for_text(frame["zone"], frame["time"], frame["seed"]), SYSTEM_INSTRUCTION)
    try:
        structured = gc.parse_json_loose(raw)
    except Exception as e:
        raise gc.GeminiError(f"Could not parse perception JSON for frame at {frame['time']}: {e}\nRaw: {raw[:300]}")
    return structured


def perceive_all(patrols, sleep_s: float = 0.4):
    """Mutates each frame dict in place, adding `vlm` = the structured perception output."""
    total = sum(len(p["frames"]) for p in patrols)
    done = 0
    for patrol in patrols:
        for frame in patrol["frames"]:
            frame["vlm"] = perceive_frame(frame)
            done += 1
            print(f"  [{done}/{total}] {patrol['patrol_id']} {frame['time']} {frame['zone']} -> {frame['vlm']['caption'][:70]}")
            time.sleep(sleep_s)
    return patrols
