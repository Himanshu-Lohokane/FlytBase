# Drone Security Analyst Agent - Assignment Report

FlytBase Agentic AI Engineer Assignment · Himanshu Lohokane

**Live app:** https://flyt-base-eight.vercel.app/
**Repo:** this one (private; see `README.md` for setup/run instructions)

---

## 1. Feature Spec

A docked security drone already flies the same patrol every day. The data it collects is only useful
if someone turns it into two things: a searchable memory of what happened, and an interruption only
when something actually needs attention.

**Value to the property owner:** replace "scrub through hours of footage" with "glance at one page, or
ask a question." The owner should know, without watching anything, who or what came by today, whether
anything needs a second look, and be able to ask a follow-up in plain language instead of hunting
through clips.

**Key requirements:**
1. **Perceive continuously, log selectively.** Every frame gets analyzed, but the log an owner sees is
   entity-level ("blue Ford F150, 2 visits today"), not a frame-by-frame dump.
2. **Alerts have to be rare and trustworthy.** A system that flags a cat on the lawn gets muted within
   a week. Alerting is a deliberate, auditable decision, not a confidence score off a model.
3. **The record is queryable after the fact** - by time, by zone, by object, or in natural language -
   because the question an owner actually has is rarely the one the system anticipated.

---

## 2. Architecture

![Architecture and data flow diagram](./docs/architecture.png)

One TypeScript implementation, two entry points. All perception, entity-aggregation, and alerting logic
lives in `web/lib/` (`perception.ts`, `aggregate.ts`, `alertRules.ts`) and is imported directly by both:

- **Offline batch builder** (`scripts/build-dataset.ts`) - runs once over the authored demo day, makes
  every expensive Gemini call, and writes a static bundle (`bundle.json` + `embeddings.json`).
- **Live analyzer** (`/analyze` → `/api/analyze-frame`) - samples an uploaded video in the browser and
  runs each frame through the same perception step, one Gemini call per frame.

**Serving layer** (Next.js on Vercel): a read-mostly dashboard over the offline bundle, merged on the
client with whatever the live path has saved to `localStorage`, plus `/api/chat` for retrieval-augmented
Q&A (one bounded LLM call per question).

**Why the split.** Alerting on live video is latency-sensitive; the judgment behind an alert isn't. By
running perception once in batch and keeping the rule engine deterministic: alerts are reproducible and
unit-testable without touching an LLM, the dashboard stays fast regardless of how expensive the upstream
VLM call was, and ingestion scales independently of serving (§7).

**Data flow:** `scenario.ts` (authored patrols, zones, timestamps) → `perception.ts` (Gemini vision/text
→ structured JSON) → `telemetry.ts` (simulated GPS/altitude/battery) → `aggregate.ts` (frame sightings →
entity events) → `alertRules.ts` (deterministic rules over those facts) → `indexing.ts` (semantic
index). `build-dataset.ts` runs this for the offline day; `VideoAnalyzer.tsx` runs the same steps for an
uploaded clip.

**Storage.** At this scale (32 frames/day, one property) a JSON bundle is the database for the offline
day, and `localStorage` is the store for a live upload. No infrastructure, trivially inspectable. §7
covers where this breaks at scale; §9 covers the multi-user version of the same gap.

**Alerting rules**, all over structured facts, none of them calling an LLM:
- `ruleLoitering` - person occurrence past a time threshold, stricter when the frame's own lighting
  reads "night" (not wall-clock time, so it works the same for the authored day and any upload)
- `ruleSuspiciousVehicle` - unrecognized vehicle in a perimeter zone, after hours
- `rulePerimeterNightActivity` - clustered person-sightings in a perimeter zone at night
- `ruleTelemetrySafety` - drone returns with low battery
- `ruleRecurrence` - an entity seen more than once

---

## 3. Assumptions

- **Dataset.** No licensed footage exists of a drone watching a real property with a real nighttime
  intruder. Used a hybrid: one real downloaded video clip run through the actual vision pipeline, plus
  an authored day of text-seeded frames for the rest of the scenario (vehicle visits, loitering, a
  suspicious vehicle). The assignment brief explicitly endorses simulated frames for exactly this
  reason. Clearly labeled in the dashboard and in `README.md`, so there's no ambiguity about which
  frames are model-analyzed vs. authored.
- **The real clip is bumper-cam footage of a car entering an underground garage**, not an aerial shot -
  licensable aerial/driveway footage at usable resolution wasn't available (one candidate was shot from
  high enough that vehicles were just pixels; rejected). Kept the clip and let the model describe it
  honestly rather than force a narrative; it still validates the full real-frame → vision → structured
  JSON → index path end to end.
- **The drone flies scheduled sorties, not continuous flight.** Docked drones have finite battery. 9
  short patrols across the day (dawn, two vehicle checks, midday, a garage check, evening, two night
  checks, pre-dawn), which is also what makes the battery-safety alert meaningful.
- **Entity identity is inferred, not tracked.** No re-identification model; "same truck as this
  morning" comes from zone continuity plus text-description similarity (§6 covers a bug this caused and
  the fix). A real limitation, called out rather than hidden - and part of why Analyze Your Video exists
  as a separate path: to test the perception model on footage that wasn't curated for the demo.

---

## 4. Tool Choices

**Gemini 2.5 Flash, with a model-fallback chain, over GPT-4V / Claude vision.** No paid API budget for
this project, and the deployed link has to answer requests for as long as FlytBase is reviewing it - a
metered key behind a public demo is a real cost and rate-limit risk. Google AI Studio's free tier is the
only genuinely free option with no billing setup, and Gemini is a true multimodal model, so one client
covers vision, text, and embeddings. Added a 3-model fallback chain (`gemini-2.5-flash` →
`gemini-flash-latest` → `gemini-flash-lite-latest`) after hitting intermittent `503` overload errors on
the free tier during testing.

**REST, not an SDK.** Called the Gemini endpoints directly (`generateContent`, `embedContent`) instead
of a client library. The REST contract is the stable surface, and it let the offline builder and the
live analyzer share one HTTP client module.

**One shared implementation for both entry points, not a language per entry point.** Splitting along
the offline/live line - say, Python for the batch job, TypeScript for the browser-facing path - is the
obvious default. Rejected it: that means two copies of the perception prompt, the entity-aggregation
algorithm, and the alert rules, and a fix only applied to one. Keeping everything in `web/lib/` means
each of those exists exactly once.

**Deterministic rules, not an LLM, for alerting.** Could have asked Gemini "is this suspicious?"
directly. Didn't: an LLM's judgment call isn't reproducible, isn't unit-testable the way the brief's own
examples demand ("alert raised at midnight"), and hides the decision logic inside a prompt where it
can't be audited. Perception reports facts; `alertRules.ts` is the only place a fact becomes a verdict,
and it's plain code a test can target.

**Next.js (App Router) + Vercel, over Streamlit.** Streamlit is faster to stand up, but the brief
rewards a presentable dashboard and a Vercel deployment specifically. Next.js also gives a clean seam
for the Q&A agent and the live analyzer: Server Components read the static bundle off disk with no
client-side loading state, and dedicated API routes handle the dynamic, per-request work.

**Gemini embeddings (3072-dim) with brute-force cosine similarity**, instead of a vector database. At
32 frames, a vector DB is overhead; cosine search is O(n) and sub-millisecond. §7 covers when this stops
being true.

**Client-side canvas frame extraction for uploads, instead of server-side ffmpeg/OpenCV.** Vercel's
serverless functions don't ship ffmpeg, and bundling it is real deployment risk for something meant to
stay up indefinitely. A browser decodes video and draws frames to a canvas natively - no server-side
video processing, and every uploaded frame becomes one short Gemini call, well under serverless
time limits.

---

## 5. Results

**Entity log** (the brief's own example):

> **blue Ford F150** - vehicle - seen 2x today
> 09:15-09:17, Driveway (1.5 min) · 16:40-16:50, Main Gate (10.5 min)

**Alert log** (also matching the brief's example):

| Severity | Type | Time | Message |
|---|---|---|---|
| Info | recurrence | 09:15 | "blue Ford F150" (vehicle) recorded 2 separate times |
| Critical | suspicious_vehicle | 22:35 | Unrecognized vehicle (dark sedan) near perimeter west after hours, 22:35-22:47 |
| Critical | loitering | 22:38 | Person loitering near perimeter west, 22:38-22:44 (6 min) |
| Critical | perimeter_night_activity | 22:38 | 2 unidentified person(s) near perimeter west at night |
| Critical | loitering | 00:10 | **Person loitering near main gate, first seen 00:10, still present at 00:22 (12 min)** |
| Warning | telemetry_safety | 03:00 | Drone returned from patrol P9 with low battery (18%) |

**Frame description, real video (garage zone):** *"Low-angle view of an empty underground parking
garage with overhead lighting."* - produced by the vision model from the actual extracted frame, not
scripted.

**One-sentence video summary:** *"The video shows a steady, low-angle pan across an empty underground
concrete parking garage illuminated by overhead lights, featuring security gates visible on the side."*

**Daily narrative**, generated from the structured log, not hand-written: *"Property security remained
mostly routine yesterday, with standard daytime visits including a mail carrier at the front porch at
12:00 and a landscaper maintaining the backyard lawn at 12:03. The resident blue Ford F150 pickup truck
was also logged arriving at 9:15 and departing through the main gate at 16:50. However, the overnight
hours brought concerning activity that requires your attention. At 22:35, an unrecognized dark sedan
parked outside the perimeter west fence, and two unidentified individuals exited the vehicle and
loitered near the fence line until 22:47. Additionally, a suspicious person in a dark hoodie spent
twelve minutes pacing near the main gate between 00:10 and 00:22. Finally, please note that patrol
drone P9 returned with a low battery of 18 percent, so its power systems should be checked."*

**Follow-up Q&A**, asked live against the deployed dashboard:
> **Q: Show all truck events**
> A: Here are all the blue Ford F150 truck events recorded today: 09:10-09:20 [driveway/main_gate] -
> entered the driveway at 09:15, parked near the garage, a delivery person exited it at 09:17 to drop
> off a package, reversed out and departed at 09:20. 16:40-16:50 [driveway/main_gate] - pulled in and
> parked at 16:40, a person in work clothing loaded a toolbox at 16:45, departed through the main gate
> at 16:50.

Reconstructed live from the indexed frames and event log via retrieval, not pre-written.

---

## 6. Testing

16 automated tests (vitest, all passing), written without any network call - they test the
deterministic logic (aggregation, alert rules, index filters) against hand-built fixtures:

- Truck logged correctly, two visits merged into one entity, entered twice (the brief's own example)
- One occurrence held across a zone change mid-visit, not fragmented into two
- Two different people in different zones at the same time stay distinct entities
- Critical loitering alert at midnight, severity correct because the frame's lighting reads night
- Zero alerts for routine, brief daytime visitors
- Suspicious-vehicle and perimeter-night-activity alerts for an unrecognized vehicle plus people at
  night; the resident's own known vehicle never flagged
- Low-battery safety alert fires; healthy battery raises nothing
- Recurring entity flagged as informational, not a security alert
- Index filters by zone, time range, object keyword, and semantic similarity (embedding call mocked)

**Two bugs found by running the pipeline and reading the real output, not by inspection:**

1. The sedan at the fence fragmented into two entities ("sedan" and "dark sedan") because the model
   mentioned color in one frame and dropped it in the next. Fixed the entity-matching to merge on zone
   continuity or description similarity - which then merged an unrelated car passing by two hours later
   into the same entity, since both were generically "sedan." Fixed by switching the similarity measure
   to a proper Jaccard index instead of overlap-over-min-length, so a bare description can't trivially
   match everything.
2. On a later full run, the same truck split into "blue Ford F150" and "blue Ford F-150" because the
   model used a hyphen in two captions and the tokenizer split on whitespace only. Separately, every
   alert's displayed timestamp was off by several hours - `Date` was silently reinterpreting a
   timezone-less string as local time before re-emitting it as UTC, which also corrupted the
   duration math downstream, not just the display. Fixed by normalizing punctuation before tokenizing,
   and forcing UTC interpretation on every parse of these wall-clock strings instead of letting `Date`
   guess. Both are now regression-tested.

**Testing against a real video I didn't author for the demo.** Downloaded an unrelated stock clip (a
person in a balaclava moving through a dark house) and ran it through the live path as an outside user
would. The pipeline held end to end: one continuous entity across 6 frames, correctly zero alerts (a
16-second clip never crosses even the 5-minute night-loitering threshold - the rule working as
designed). What it did surface: the Q&A chat runs server-side with no access to the browser's
`localStorage`, so it could discuss the demo day but not an uploaded video. Fixed by having the client
send the local upload's data along with each question; verified live against that same clip.

---

## 7. Reasoning About Scale

This prototype is one property, one drone, ~30 frames a day. At real scale:

- **Ingestion** moves from a simulated list to an MQTT/webhook stream into a queue; video is sampled at
  the edge and pushed to object storage instead of processed synchronously.
- **Perception cost, not compute, is the real bottleneck.** Running a VLM on every frame of an
  unchanging scene doesn't scale to a 24/7 feed. A cheap motion/change detector should gate which
  frames reach the VLM at all - a pre-filter stage ahead of perception, not a redesign of it.
- **Perception → facts → rules is what makes this scale safely.** Alerting stays deterministic and
  doesn't slow down as volume grows; it's the perception step, already isolated and fallback-chained,
  that scales horizontally behind a queue.
- **Storage** moves from a JSON file to Postgres plus object storage/CDN for frames plus a real vector
  index (pgvector or managed), once frame counts move from dozens to millions.
- **Serving stays architecturally identical** - the dashboard and the RAG agent don't change shape,
  only their backing store. That's the payoff of decoupling ingestion from serving from day one.
- **Alert delivery** moves from "open the dashboard" to push (SMS/webhook/mobile). At one property
  that's a nice-to-have; at fleet scale it's the entire point.

---

## 8. AI Tool Usage

Built with Claude Code.

---

## 9. Next Steps

- Real entity re-identification via appearance embeddings instead of text-signature matching
- Edge pre-filtering before the VLM call for continuous-feed scale
- Shared database (Postgres / Vercel KV) for uploaded-video results instead of per-browser `localStorage`
- Push notifications for critical alerts
- Human-in-the-loop false-alarm feedback on critical alerts
- Multi-property / multi-drone dashboard view
