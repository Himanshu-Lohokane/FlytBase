// The offline dataset builder - replaces the old Python pipeline/src/build_dataset.py
// entirely. Runs once (locally, not on Vercel) to produce web/data/bundle.json
// and web/data/embeddings.json. Uses the exact same lib/ modules
// (perception.ts, gemini.ts, aggregate.ts, alertRules.ts) that the live
// "Analyze Your Video" path uses at request time - one implementation,
// two entry points, not two implementations.
//
// Run: npm run build:dataset   (from web/, needs GEMINI_API_KEY in .env.local)
import fs from "fs";
import path from "path";
import dotenv from "dotenv";
dotenv.config({ path: path.join(__dirname, "..", ".env.local") });
import { PATROLS, PROPERTY, KNOWN_VEHICLES, dateForPatrol } from "../lib/scenario";
import { buildTelemetry } from "../lib/telemetry";
import { buildEvents } from "../lib/aggregate";
import { buildAllAlerts } from "../lib/alertRules";
import { analyzeImageBase64, embedText, generateText, parseJsonLoose } from "../lib/gemini";
import { PERCEPTION_SYSTEM_INSTRUCTION, imageFramePrompt, syntheticFramePrompt } from "../lib/perception";
import type { Frame, DataBundle } from "../lib/types";

const PUBLIC_FRAMES_DIR = path.join(__dirname, "..", "public", "frames");
const DATA_DIR = path.join(__dirname, "..", "data");
const PERIMETER_ZONES = ["perimeter_east", "perimeter_west"];

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function perceiveOne(zone: string, time: string, seedOrImage: { kind: "synthetic"; seed: string } | { kind: "real"; imageFile: string }) {
  const raw =
    seedOrImage.kind === "synthetic"
      ? await generateText(syntheticFramePrompt(zone, time, seedOrImage.seed), PERCEPTION_SYSTEM_INSTRUCTION, 0.1)
      : await analyzeImageBase64(
          fs.readFileSync(path.join(PUBLIC_FRAMES_DIR, seedOrImage.imageFile)).toString("base64"),
          imageFramePrompt(zone, time),
          PERCEPTION_SYSTEM_INSTRUCTION
        );
  return parseJsonLoose(raw);
}

async function main() {
  console.log("1/6 running perception (Gemini) on every frame...");
  const frames: Frame[] = [];
  let total = 0;
  for (const p of PATROLS) total += p.frames.length;
  let done = 0;

  for (const patrol of PATROLS) {
    const date = dateForPatrol(patrol.patrolId);
    for (let i = 0; i < patrol.frames.length; i++) {
      const f = patrol.frames[i];
      const vlm =
        f.source === "synthetic"
          ? await perceiveOne(f.zone, f.time, { kind: "synthetic", seed: f.seed })
          : await perceiveOne(f.zone, f.time, { kind: "real", imageFile: f.imageFile });
      frames.push({
        frame_id: `${patrol.patrolId}-${String(i).padStart(2, "0")}`,
        patrol_id: patrol.patrolId,
        timestamp: `${date}T${f.time}`,
        zone: f.zone,
        source: f.source,
        image_file: f.source === "real_video" ? f.imageFile : null,
        vlm,
      });
      done++;
      console.log(`  [${done}/${total}] ${patrol.patrolId} ${f.time} ${f.zone} -> ${vlm.caption.slice(0, 70)}`);
      await sleep(300);
    }
  }

  console.log("2/6 simulating telemetry...");
  const telemetry = buildTelemetry(PATROLS);

  console.log("3/6 aggregating entity events...");
  const events = buildEvents(frames, { zoneIsInformative: true, continuityGapMinutes: 15 });

  console.log("4/6 evaluating alert rules...");
  const alerts = buildAllAlerts({
    frames,
    events,
    telemetry,
    knownVehicleDescriptions: KNOWN_VEHICLES.map((v) => v.description),
    perimeterZones: PERIMETER_ZONES,
    perimeterNightGapMinutes: 20,
  });

  console.log("5/6 building semantic index (embeddings)...");
  const embeddings: Record<string, number[]> = {};
  for (const f of frames) {
    embeddings[f.frame_id] = await embedText(`${f.zone} | ${f.vlm.caption} | behavior: ${f.vlm.behavior}`);
    await sleep(200);
  }

  console.log("6/6 generating summaries...");
  const realVideoFrames = frames.filter((f) => f.source === "real_video");
  const videoSummary = realVideoFrames.length
    ? await generateText(
        "Here are frame-by-frame captions from one continuous video clip, in order:\n" +
          realVideoFrames.map((f) => `- ${f.timestamp.slice(11)}: ${f.vlm.caption}`).join("\n") +
          "\n\nWrite exactly one sentence that summarizes what happens in this clip.",
        undefined,
        0.2
      )
    : "";

  const logLines = frames.map((f) => `- ${f.timestamp} [${f.zone}]: ${f.vlm.caption}`).join("\n");
  const eventLines = events
    .map((e) => `- ${e.description}: seen ${e.total_occurrences}x, first ${e.first_seen}, last ${e.last_seen}`)
    .join("\n");
  const alertLines = alerts.map((a) => `- [${a.severity.toUpperCase()}] ${a.message}`).join("\n") || "- none";
  const dailyNarrative = await generateText(
    "You are a drone security analyst writing the end-of-day summary for a property owner.\n\n" +
      `Frame log:\n${logLines}\n\nRecurring entities:\n${eventLines}\n\nAlerts raised:\n${alertLines}\n\n` +
      "Write a short (4-6 sentence) daily narrative a non-technical property owner would find useful: " +
      "what happened, what's routine, what needs their attention. Be concrete, cite times and zones. " +
      "Plain prose only, no markdown formatting (no asterisks, no headers).",
    undefined,
    0.3
  );

  const bundle: DataBundle = {
    property: PROPERTY,
    frames,
    telemetry,
    events,
    alerts,
    video_summary: videoSummary,
    daily_narrative: dailyNarrative,
  };

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, "bundle.json"), JSON.stringify(bundle, null, 2));
  fs.writeFileSync(path.join(DATA_DIR, "embeddings.json"), JSON.stringify(embeddings));

  console.log(`\nDone. ${frames.length} frames, ${events.length} events, ${alerts.length} alerts.`);
  console.log(`Video summary: ${videoSummary}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
