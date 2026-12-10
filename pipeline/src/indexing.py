"""
Frame-by-frame index: every frame is stored with its timestamp, zone, and
structured perception output, queryable by time, by zone, by object keyword,
or by free-text semantic similarity (brute-force cosine over Gemini
embeddings - fine at this scale; see report for how this becomes a real
vector DB index at fleet scale).
"""
import math
from datetime import datetime
from . import gemini_client as gc


def embed_frames(frames: list, sleep_s: float = 0.2) -> dict:
    """Returns {frame_id: embedding_vector}."""
    import time
    vectors = {}
    for f in frames:
        text = f"{f['zone']} | {f['vlm']['caption']} | behavior: {f['vlm']['behavior']}"
        vectors[f["frame_id"]] = gc.embed_text(text)
        time.sleep(sleep_s)
    return vectors


def _cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


def semantic_search(query: str, frames: list, embeddings: dict, top_k: int = 5) -> list:
    q_vec = gc.embed_text(query)
    scored = []
    for f in frames:
        vec = embeddings.get(f["frame_id"])
        if vec is None:
            continue
        scored.append((_cosine(q_vec, vec), f))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [f for _, f in scored[:top_k]]


def filter_by_time(frames: list, start: str = None, end: str = None) -> list:
    def in_range(f):
        t = f["timestamp"]
        if start and t < start:
            return False
        if end and t > end:
            return False
        return True
    return [f for f in frames if in_range(f)]


def filter_by_zone(frames: list, zone: str) -> list:
    return [f for f in frames if f["zone"] == zone]


def filter_by_object_keyword(frames: list, keyword: str) -> list:
    kw = keyword.lower()
    out = []
    for f in frames:
        objs = f["vlm"].get("objects", [])
        hay = " ".join([
            f["vlm"].get("caption", ""),
            *(o.get("subtype") or "" for o in objs),
            *(o.get("color") or "" for o in objs),
            *(o.get("make_model_guess") or "" for o in objs),
            *(o.get("category") or "" for o in objs),
        ]).lower()
        if kw in hay:
            out.append(f)
    return out
