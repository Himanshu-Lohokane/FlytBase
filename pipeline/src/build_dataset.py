"""
Orchestrator: runs the full offline pipeline once and writes a data bundle
that the (separately deployed) dashboard reads. This split - expensive batch
perception now, cheap read-only serving later - is deliberate; see the
Architecture section of the report for the scaling argument.

Usage: python -m src.build_dataset
"""
import copy
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PIPELINE_ROOT = os.path.dirname(HERE)
REPO_ROOT = os.path.dirname(PIPELINE_ROOT)
OUTPUT_DIR = os.path.join(PIPELINE_ROOT, "data", "output")
WEB_DATA_DIR = os.path.join(REPO_ROOT, "web", "data")
WEB_PUBLIC_FRAMES_DIR = os.path.join(REPO_ROOT, "web", "public", "frames")

sys.path.insert(0, REPO_ROOT)

from pipeline.src import real_frames, perceive, telemetry as telemetry_mod, events as events_mod
from pipeline.src import alert_rules, indexing, summarize
from pipeline.src.scenario import PATROLS, PROPERTY, date_for_patrol


def assign_ids_and_timestamps(patrols):
    frames = []
    for patrol in patrols:
        date = date_for_patrol(patrol["patrol_id"])
        for i, f in enumerate(patrol["frames"]):
            f["frame_id"] = f"{patrol['patrol_id']}-{i:02d}"
            f["timestamp"] = f"{date}T{f['time']}"
            f["patrol_id"] = patrol["patrol_id"]
            frames.append(f)
    return frames


def main():
    print("1/7 extracting real-video frames...")
    patrols = copy.deepcopy(PATROLS)
    real_frames.extract_all(patrols)

    print("2/7 running perception (Gemini) on every frame...")
    perceive.perceive_all(patrols)

    frames = assign_ids_and_timestamps(patrols)

    print("3/7 simulating telemetry...")
    telemetry = telemetry_mod.build_telemetry(patrols)

    print("4/7 aggregating entity events...")
    events = events_mod.build_events(frames)

    print("5/7 evaluating alert rules...")
    alerts = alert_rules.build_all_alerts(frames, events, telemetry)

    print("6/7 building semantic index (embeddings)...")
    embeddings = indexing.embed_frames(frames)

    print("7/7 generating summaries...")
    real_video_frames = [f for f in frames if f["source"] == "real_video"]
    video_summary = summarize.summarize_video(real_video_frames) if real_video_frames else ""
    daily_narrative = summarize.summarize_day(frames, events, alerts)

    os.makedirs(OUTPUT_DIR, exist_ok=True)
    os.makedirs(WEB_DATA_DIR, exist_ok=True)
    os.makedirs(WEB_PUBLIC_FRAMES_DIR, exist_ok=True)

    frames_out = []
    for f in frames:
        rec = {
            "frame_id": f["frame_id"],
            "patrol_id": f["patrol_id"],
            "timestamp": f["timestamp"],
            "zone": f["zone"],
            "source": f["source"],
            "image_file": f.get("image_file"),
            "vlm": f["vlm"],
        }
        frames_out.append(rec)

    bundle = {
        "property": PROPERTY,
        "frames": frames_out,
        "telemetry": telemetry,
        "events": events,
        "alerts": alerts,
        "video_summary": video_summary,
        "daily_narrative": daily_narrative,
    }

    with open(os.path.join(OUTPUT_DIR, "bundle.json"), "w") as fp:
        json.dump(bundle, fp, indent=2)
    with open(os.path.join(OUTPUT_DIR, "embeddings.json"), "w") as fp:
        json.dump(embeddings, fp)

    # publish to the web app
    with open(os.path.join(WEB_DATA_DIR, "bundle.json"), "w") as fp:
        json.dump(bundle, fp, indent=2)
    with open(os.path.join(WEB_DATA_DIR, "embeddings.json"), "w") as fp:
        json.dump(embeddings, fp)

    src_frames_dir = os.path.join(PIPELINE_ROOT, "data", "frames")
    if os.path.isdir(src_frames_dir):
        for fn in os.listdir(src_frames_dir):
            shutil.copy(os.path.join(src_frames_dir, fn), os.path.join(WEB_PUBLIC_FRAMES_DIR, fn))

    print(f"\nDone. {len(frames_out)} frames, {len(events)} events, {len(alerts)} alerts.")
    print(f"Video summary: {video_summary}")
    print(f"Wrote bundle to {WEB_DATA_DIR}")


if __name__ == "__main__":
    main()
