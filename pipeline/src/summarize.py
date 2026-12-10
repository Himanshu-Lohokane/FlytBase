"""Natural-language synthesis over the day's structured log: a one-sentence
summary of the real video clip (brownie point), and a short daily narrative."""
from . import gemini_client as gc


def summarize_video(real_video_frames: list) -> str:
    captions = "\n".join(f"- {f['time']}: {f['vlm']['caption']}" for f in real_video_frames)
    prompt = (
        "Here are frame-by-frame captions from one continuous video clip, in order:\n"
        f"{captions}\n\n"
        "Write exactly one sentence that summarizes what happens in this clip."
    )
    return gc.generate_text(prompt, temperature=0.2)


def summarize_day(frames: list, events: list, alerts: list) -> str:
    log_lines = "\n".join(f"- {f['timestamp']} [{f['zone']}]: {f['vlm']['caption']}" for f in frames)
    event_lines = "\n".join(
        f"- {e['description']}: seen {e['total_occurrences']}x, first {e['first_seen']}, last {e['last_seen']}"
        for e in events
    )
    alert_lines = "\n".join(f"- [{a['severity'].upper()}] {a['message']}" for a in alerts) or "- none"
    prompt = (
        "You are a drone security analyst writing the end-of-day summary for a property owner.\n\n"
        f"Frame log:\n{log_lines}\n\nRecurring entities:\n{event_lines}\n\nAlerts raised:\n{alert_lines}\n\n"
        "Write a short (4-6 sentence) daily narrative a non-technical property owner would find useful: "
        "what happened, what's routine, what needs their attention. Be concrete, cite times and zones. "
        "Plain prose only, no markdown formatting (no asterisks, no headers)."
    )
    return gc.generate_text(prompt, temperature=0.3)
