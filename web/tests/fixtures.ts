// Hand-built frames that exercise the exact behaviors the assignment calls
// out by name ("truck logged correctly", "alert raised at midnight") without
// any network call - these test the deterministic aggregation/alerting
// logic, not Gemini itself. TS twin of pipeline's old conftest.py fixtures.
import type { Frame, DetectedObject } from "@/lib/types";

function frame(
  frameId: string,
  patrolId: string,
  timestamp: string,
  zone: string,
  objects: DetectedObject[],
  lighting: "day" | "dusk" | "night" = "day"
): Frame {
  return {
    frame_id: frameId,
    patrol_id: patrolId,
    timestamp,
    zone,
    source: "synthetic",
    image_file: null,
    vlm: {
      caption: "test frame",
      objects,
      people_count: objects.filter((o) => o.category === "person").length,
      vehicle_count: objects.filter((o) => o.category === "vehicle").length,
      behavior: "test",
      lighting,
    },
  };
}

function truck(color = "blue", makeModel = "Ford F150"): DetectedObject {
  return { category: "vehicle", subtype: "pickup truck", color, make_model_guess: makeModel };
}
function person(subtype = "person"): DetectedObject {
  return { category: "person", subtype, color: null, make_model_guess: null };
}

export function truckTwiceFrames(): Frame[] {
  return [
    frame("F1", "P1", "2026-12-09T09:15:30", "driveway", [truck()]),
    frame("F2", "P1", "2026-12-09T09:20:00", "driveway", [truck()]),
    frame("F3", "P2", "2026-12-09T16:40:00", "driveway", [truck()]),
    frame("F4", "P2", "2026-12-09T16:50:00", "main_gate", [truck()]),
  ];
}

export function midnightLoiteringFrames(): Frame[] {
  return [
    frame("F10", "P8", "2026-12-10T00:10:00", "main_gate", [person("person in dark hoodie")], "night"),
    frame("F11", "P8", "2026-12-10T00:15:00", "main_gate", [person("person in dark hoodie")], "night"),
    frame("F12", "P8", "2026-12-10T00:22:00", "main_gate", [person("person in dark hoodie")], "night"),
    frame("F13", "P8", "2026-12-10T00:29:00", "main_gate", [person("person in dark hoodie")], "night"),
  ];
}

export function normalDaytimeFrames(): Frame[] {
  return [
    frame("F20", "P3", "2026-12-09T12:00:00", "front_porch", [person("mail carrier")]),
    frame("F21", "P3", "2026-12-09T12:03:30", "backyard", [person("landscaper")]),
  ];
}

export function suspiciousVehicleFrames(): Frame[] {
  return [
    frame("F30", "P7", "2026-12-09T22:35:00", "perimeter_west", [
      { category: "vehicle", subtype: "sedan", color: "dark", make_model_guess: null },
    ], "night"),
    frame("F31", "P7", "2026-12-09T22:38:00", "perimeter_west", [
      { category: "vehicle", subtype: "sedan", color: "dark", make_model_guess: null },
      person("unidentified person"),
      person("unidentified person"),
    ], "night"),
  ];
}
