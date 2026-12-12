// The frame index: queryable by time, by zone, by object keyword, or by
// semantic similarity. Pulled out as pure functions (used by FrameLogClient
// for the structured filters and by /api/chat for retrieval) instead of
// being reimplemented inline in each place that needs to query frames.
import type { Frame } from "./types";
import { cosineSim } from "./gemini";

export function filterByZone(frames: Frame[], zone: string): Frame[] {
  return frames.filter((f) => f.zone === zone);
}

export function filterByTime(frames: Frame[], startHHMM?: string, endHHMM?: string): Frame[] {
  return frames.filter((f) => {
    const time = f.timestamp.slice(11, 16);
    if (startHHMM && time < startHHMM) return false;
    if (endHHMM && time > endHHMM) return false;
    return true;
  });
}

export function filterByObjectKeyword(frames: Frame[], keyword: string): Frame[] {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return frames;
  return frames.filter((f) => {
    const hay = [
      f.vlm.caption,
      f.vlm.behavior,
      ...f.vlm.objects.flatMap((o) => [o.category, o.subtype, o.color, o.make_model_guess]),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(kw);
  });
}

export function rankFramesByEmbedding(
  queryVec: number[],
  frames: Frame[],
  embeddings: Record<string, number[]>,
  topK = 10
): Frame[] {
  return frames
    .map((f) => ({ f, score: embeddings[f.frame_id] ? cosineSim(queryVec, embeddings[f.frame_id]) : -1 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((x) => x.f);
}
