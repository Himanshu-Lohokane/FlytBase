import { describe, it, expect } from "vitest";
import { filterByZone, filterByTime, filterByObjectKeyword, rankFramesByEmbedding } from "@/lib/indexing";
import type { Frame } from "@/lib/types";

function frame(id: string, timestamp: string, zone: string, caption: string, objects: Frame["vlm"]["objects"]): Frame {
  return {
    frame_id: id,
    patrol_id: "P1",
    timestamp,
    zone,
    source: "synthetic",
    image_file: null,
    vlm: { caption, objects, behavior: "", people_count: 0, vehicle_count: 0, lighting: "day" },
  };
}

const FRAMES: Frame[] = [
  frame("F1", "2026-12-09T09:15:30", "driveway", "A blue Ford F150 pickup truck enters the driveway.", [
    { category: "vehicle", subtype: "pickup truck", color: "blue", make_model_guess: "Ford F150" },
  ]),
  frame("F2", "2026-12-09T12:00:00", "front_porch", "A mail carrier approaches on foot.", [
    { category: "person", subtype: "mail carrier", color: null, make_model_guess: null },
  ]),
  frame("F3", "2026-12-10T00:10:00", "main_gate", "A person in a dark hoodie loiters near the gate.", [
    { category: "person", subtype: "person in dark hoodie", color: null, make_model_guess: null },
  ]),
];

describe("indexing", () => {
  it("filters by zone", () => {
    expect(filterByZone(FRAMES, "driveway").map((f) => f.frame_id)).toEqual(["F1"]);
  });

  it("filters by time range", () => {
    const result = filterByTime(FRAMES, "10:00", "23:59");
    expect(result.map((f) => f.frame_id)).toEqual(["F2"]);
  });

  it("filters by object keyword matching make/model", () => {
    expect(filterByObjectKeyword(FRAMES, "F150").map((f) => f.frame_id)).toEqual(["F1"]);
  });

  it("filters by object keyword matching category", () => {
    const result = filterByObjectKeyword(FRAMES, "person").map((f) => f.frame_id);
    expect(new Set(result)).toEqual(new Set(["F2", "F3"]));
  });

  it("ranks frames by (pre-computed) embedding similarity", () => {
    const embeddings = { F1: [1, 0], F2: [0, 1], F3: [0, 0.9] };
    const top = rankFramesByEmbedding([1, 0], FRAMES, embeddings, 1);
    expect(top[0].frame_id).toBe("F1");
  });
});
