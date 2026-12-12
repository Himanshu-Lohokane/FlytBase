// TypeScript twin of pipeline/src/perceive.py's prompt - same schema, so a
// frame from an uploaded video and a frame from the offline pipeline are
// structured identically. Perception reports facts only; judgment (is this
// worth an alert) is a separate, deterministic step - see aggregate.ts.

export const PERCEPTION_SYSTEM_INSTRUCTION = `You are the perception module of a drone security-monitoring system.
You are given one frame from a video. Extract ONLY what is observable. Do not speculate about intent,
and do not label anything as "suspicious" or "an alert" - that judgment happens elsewhere. Always
respond with a single JSON object, no markdown fences, matching exactly this shape:

{
  "caption": "one plain sentence describing the scene, in the style of a security log entry",
  "objects": [
    {"category": "vehicle|person|animal|other",
     "subtype": "for vehicles: body type e.g. 'pickup truck', 'sedan'. for people: a short role/appearance descriptor you can observe, e.g. 'delivery courier in brown uniform', 'person in dark hoodie' - NOT just 'adult'",
     "color": "string or null",
     "make_model_guess": "string or null"}
  ],
  "people_count": 0,
  "vehicle_count": 0,
  "behavior": "short phrase on what any people/vehicles are doing, e.g. 'parking', 'standing still', 'walking away'",
  "lighting": "day|dusk|night"
}`;

export interface DetectedObject {
  category: "vehicle" | "person" | "animal" | "other";
  subtype: string | null;
  color: string | null;
  make_model_guess: string | null;
}

export interface VlmOutput {
  caption: string;
  objects: DetectedObject[];
  people_count: number;
  vehicle_count: number;
  behavior: string;
  lighting: "day" | "dusk" | "night";
}

export function perceptionPrompt(timestampSeconds: number): string {
  return `This image is one frame sampled at ${timestampSeconds.toFixed(1)}s into an uploaded video. Produce the JSON object described in your instructions.`;
}

// Used by the offline dataset builder for authored/synthetic frames - same
// system instruction and JSON schema as the image path above, so a frame
// backed by a real photo and one backed by a text seed are structured
// identically downstream.
export function syntheticFramePrompt(zone: string, time: string, seed: string): string {
  return (
    `Zone: ${zone}\nTime: ${time}\n` +
    `Observation (reported by the patrol log, treat as ground truth of what the camera saw): ${seed}\n\n` +
    "Produce the JSON object described in your instructions."
  );
}

export function imageFramePrompt(zone: string, time: string): string {
  return `Zone: ${zone}\nTime: ${time}\nThis image is one frame from the patrol camera. Produce the JSON object described in your instructions.`;
}
