# Drone Security Analyst Agent — Assignment Report

FlytBase Agentic AI Engineer assignment · Himanshu Lohokane · 2026-12-10

**Live app:** https://flyt-base-eight.vercel.app/
**Repo:** this one (private; see `README.md` for setup/run instructions and what's real vs. simulated)

---

## 1. Feature spec

**The pitch, one line:** a docked drone that already flies past your gate every day should also
remember what it saw and tell you the one thing that actually matters — without you watching a live
feed.

**Value to a property owner.** Today a dock-mounted security drone produces raw video and telemetry
that nobody has time to watch. The value isn't the footage — it's turning that footage into (a) a
searchable memory of "what happened today" and (b) an interruption only when something actually
deserves attention. An owner should be able to glance at one page in the morning and know: who/what
came by, whether anything needs a second look, and be able to ask a follow-up question ("did a
stranger come by the garage last night?") instead of scrubbing through video.

**Key requirements:**
1. **Perceive continuously, log selectively.** Every frame gets analysed and indexed, but the *log*
   presented to the owner is entity-level ("blue Ford F150 — 2 visits today"), not frame-level noise.
2. **Alerts must be rare and trustworthy.** A system that pings the owner for a cat crossing the lawn
   gets ignored within a week. Alerting has to be a deliberate, auditable decision — not a confidence
   threshold on a model's output.
3. **The record has to be queryable after the fact**, by time, by zone, or by object ("show all truck
   events"), and answerable in natural language — because the real question an owner has is rarely the
   one the system anticipated.

---

## 2. Architecture

**One TypeScript implementation, two entry points - not two pipelines.** The single most important
architectural decision here isn't the offline/online split below; it's that both halves of it call the
*same* code. An earlier version of this project ran the offline dataset build in Python
(`pipeline/src/*.py`) and the live upload path in TypeScript (`web/lib/*.ts`), which meant the
perception prompt, the entity-aggregation algorithm, and the alert rules were each written twice, once
per language. A reviewer pointed out - correctly - that this is a real correctness risk, not just a
style complaint: a bug fixed in one language can silently keep existing in the other, and I'd already
hit exactly that shape of bug once (see §6). I consolidated everything into `web/lib/` (TypeScript) and
deleted the Python implementation; the offline builder and the live analyzer now both import
`perception.ts`, `aggregate.ts`, and `alertRules.ts` directly.

![Architecture and data flow diagram](./docs/architecture.png)

**Entry point 1 (offline, batch):** `scripts/build-dataset.ts` runs once over the authored demo day -
all the expensive Gemini calls happen here - and writes a static data bundle (`web/data/bundle.json` +
`embeddings.json`). **Entry point 2 (live):** uploading a video on `/analyze` samples frames in the
browser and sends each through `/api/analyze-frame`, which calls the exact same perception step.
**Online serving** (Next.js on Vercel): a read-mostly dashboard over the offline bundle, merged on the
client with whatever the live path has saved to this browser's `localStorage`, plus `/api/chat`
(retrieval + one bounded LLM call per question).

**Why split it this way (the part that's still true).** Alerting on live video is latency-sensitive but
the *judgment* behind an alert shouldn't be. By doing the bulk of perception once (batch) and keeping
the rule engine deterministic, I get: (1) alerts that are reproducible and unit-testable without hitting
an LLM, (2) a dashboard that stays fast and cheap to serve regardless of how expensive the VLM call was
upstream, and (3) a clean seam for scaling ingestion independently of serving (§7).

**Data flow.** `lib/scenario.ts` defines one authored day of patrols (times, zones, what the camera
saw) → `lib/perception.ts` turns each frame (real JPEG or text seed, offline; an uploaded frame, live)
into structured JSON via Gemini → `lib/telemetry.ts` simulates GPS/altitude/battery for the offline day
→ `lib/aggregate.ts` aggregates frame-level sightings into entities with enter/exit occurrences →
`lib/alertRules.ts` evaluates deterministic rules over those structured facts → `lib/indexing.ts`
builds the semantic index. `scripts/build-dataset.ts` orchestrates all of it for the offline day;
`components/VideoAnalyzer.tsx` orchestrates the same steps for an uploaded clip.

**Storage.** For this prototype's scale (32 frames/day, one property), a JSON bundle *is* the database
for the offline day, and `localStorage` is the store for a live upload — no infrastructure to stand up,
trivially inspectable. §7 covers exactly where this breaks and what replaces it; §9 covers the
multi-user version of the same gap.

**Alerting.** Rule families, all operating on structured facts, none of them calling an LLM:
`ruleLoitering` (person occurrence ≥ threshold minutes, stricter when the frame's own lighting reads
"night" - not a wall-clock hour, so this works identically for the authored day and an arbitrary
upload), `ruleSuspiciousVehicle` (unrecognized vehicle + perimeter zone + after hours - offline-only,
needs a zone concept), `rulePerimeterNightActivity` (clusters of person-sightings in perimeter zones at
night, catching groups even when no single entity's occurrence alone crosses the loitering threshold -
offline-only), `ruleTelemetrySafety` (drone returns with low battery - offline-only, needs telemetry),
and `ruleRecurrence` (an entity seen more than once - applies to both entry points).

---

## 3. Assumptions

- **Dataset.** No licensed dataset exists of an actual drone watching a real property with a real
  nighttime intruder — for obvious reasons. I used a **hybrid**: one real downloaded video clip
  (royalty-free, Pixabay) run through the actual vision pipeline to prove it works on genuine pixels,
  plus an authored day of text-seeded "frames" for the rest of the scenario (vehicle visits, loitering,
  a suspicious vehicle). The assignment's own brief explicitly endorses this ("Simulate video frames
  with text descriptions") — I leaned on it specifically for the scenarios that can't ethically/
  practically be sourced as stock footage. **This is clearly labeled in the UI and in `README.md`** so
  there's no ambiguity about which frames are genuinely model-analyzed vs. authored.
- **The real clip turned out to be bumper-cam footage of a car entering an underground parking
  garage**, not an aerial/driveway shot as I'd hoped (I'd searched for "drone + driveway + car" stock
  footage; everything licensable was either too generic or, in one case, an aerial shot so high that
  vehicles were unidentifiable dots — I checked and rejected that one before settling on this clip). I
  kept it and let the model describe it honestly (an empty garage interior) rather than force a
  narrative — it still validates the full real-frame → Gemini vision → structured JSON → index path
  end to end, and supplies the one-sentence video summary.
- **Drone flies scheduled sorties, not continuously.** A docked security drone has finite battery; I
  modeled 9 short patrols/day (dawn, two vehicle checks, midday, a garage check, evening, two night
  checks, pre-dawn) rather than 24/7 flight — more realistic, and it's what makes the telemetry/battery
  safety alert meaningful.
- **Entity identity is inferred, not tracked.** With no real re-identification model, "is this the same
  truck as this morning" is decided from zone continuity + text-description similarity (§6 has the
  full story, including a bug this surfaced and how I fixed it). This is a real limitation, called out
  explicitly rather than hidden — and it's exactly why the separate "Analyze Your Video" feature
  exists: so a reviewer can test the actual perception model on arbitrary footage, not just the
  curated demo day.

---

## 4. Tool choices

**Gemini 2.5 Flash (with a model-fallback chain) over GPT-4V / Claude vision.** I don't have a paid API
key for this project, and a deployed link has to stay up and answer requests for as long as FlytBase is
reviewing it — a live, metered API key embedded in a public demo is a real cost/rate-limit risk. Google
AI Studio's free tier was the only option that's genuinely free with no billing setup, and Gemini is a
true multimodal VLM (not just a captioning model), so it does both the vision step and the text/
embedding steps with one client. I added a 3-model fallback chain (`gemini-2.5-flash` →
`gemini-flash-latest` → `gemini-flash-lite-latest`) after hitting intermittent `503 overloaded` errors
on the free tier during testing — a concrete example of designing for the failure mode I actually
observed, not a hypothetical one.

**REST, not an SDK.** I called the Gemini REST endpoints directly (`generateContent`, `embedContent`)
rather than pulling in a client library. The REST contract is the stable surface, and it meant the
offline builder and the live analyzer could share one HTTP client module instead of each needing its
own SDK dependency.

**One shared TypeScript implementation, not Python-for-batch plus TypeScript-for-live.** This wasn't
the original design - see §8 for how it changed. The first version split cleanly along the offline/live
line, which seemed reasonable (Python for the OpenCV-based batch job, TypeScript for the browser-facing
live path) until it meant maintaining two copies of the perception prompt, the entity-aggregation
algorithm, and the alert rules. Consolidating into `web/lib/` removed that risk entirely: there is now
exactly one place each of those lives, imported by both entry points.

**Deterministic rules, not an LLM, for alerting.** I could have asked Gemini "is this suspicious?"
directly. I didn't, on purpose: an LLM's judgment call isn't reproducible, isn't unit-testable in the
way the assignment asks for ("alert raised at midnight"), and burying the actual decision logic inside
a prompt makes it un-auditable. Perception (Gemini) reports facts; `alertRules.ts` is the only place
that turns facts into a verdict, and it's plain, synchronous code I can write a test against.

**Next.js (App Router) + Vercel over Streamlit.** Streamlit would have been faster to stand up, but the
brief explicitly rewards a "good-looking, presentable dashboard," and I wanted a Vercel deployment
specifically. Next.js also gave a clean seam for the Q&A agent and the live video analyzer: Server
Components read the static bundle directly off disk (no client-side loading spinners for the main
dashboard), and dedicated API routes handle the dynamic, per-request pieces.

**Gemini embeddings (`gemini-embedding-001`, 3072-dim) + brute-force cosine similarity** for the
semantic index, instead of a vector database. At 32 frames, a vector DB is pure overhead; brute-force
cosine is O(n) and takes single-digit milliseconds. §7 covers exactly when this stops being true.

**Client-side (canvas) frame extraction for the video-upload feature, instead of server-side
ffmpeg/OpenCV.** Vercel's serverless functions don't ship with ffmpeg, and installing it adds real
deployment risk for a feature that's meant to be a reliable, always-on demo. A browser can decode a
video and draw frames to a `<canvas>` natively — no server video processing at all, and every uploaded
frame becomes a single, short Gemini vision call (well under Vercel's per-invocation time limits),
rather than one long server-side job.

---

## 5. Results

**Entity log (the exact example the brief asks for):**

> **blue Ford F150** — vehicle — seen 2× today
> 09:15–09:17, Driveway (1.5 min) · 16:40–16:50, Main Gate (10.5 min)

**Alert log (also matching the brief's own example almost verbatim):**

| Severity | Type | Time | Message |
|---|---|---|---|
| Info | recurrence | 09:15 | "blue Ford F150" (vehicle) recorded 2 separate times |
| Critical | suspicious_vehicle | 22:35 | Unrecognized vehicle (dark sedan) near perimeter west after hours, 22:35–22:47 |
| Critical | loitering | 22:38 | Person loitering near perimeter west, 22:38–22:44 (6 min) |
| Critical | perimeter_night_activity | 22:38 | 2 unidentified person(s) near perimeter west at night |
| Critical | loitering | 00:10 | **Person loitering near main gate, first seen 00:10, still present at 00:22 (12 min)** |
| Warning | telemetry_safety | 03:00 | Drone returned from patrol P9 with low battery (18%) |

**Frame description, real video (patrol P4, garage zone):** *"Low-angle view of an empty underground
parking garage with overhead lighting."* — genuinely produced by the vision model from the actual
extracted JPEG, not scripted. (Exact wording varies run to run, same as any VLM - see §6 for how that
variability itself surfaced two real bugs.)

**One-sentence video summary (brownie point):** *"The video shows a steady, low-angle pan across an
empty underground concrete parking garage illuminated by overhead lights, featuring security gates
visible on the side."*

**Daily narrative, generated from the full day's structured log** (not hand-written): *"Property
security remained mostly routine yesterday, with standard daytime visits including a mail carrier at
the front porch at 12:00 and a landscaper maintaining the backyard lawn at 12:03. The resident blue
Ford F150 pickup truck was also logged arriving at 9:15 and departing through the main gate at 16:50.
However, the overnight hours brought concerning activity that requires your attention. At 22:35, an
unrecognized dark sedan parked outside the perimeter west fence, and two unidentified individuals
exited the vehicle and loitered near the fence line until 22:47. Additionally, a suspicious person in a
dark hoodie spent twelve minutes pacing near the main gate between 00:10 and 00:22. Finally, please
note that patrol drone P9 returned with a low battery of 18 percent, so its power systems should be
checked."*

**Follow-up Q&A (brownie point), asked live against the deployed dashboard:**
> **Q: Show all truck events**
> A: Here are all the blue Ford F150 truck events recorded today: 09:10–09:20 [driveway/main_gate] —
> entered the driveway at 09:15, parked near the garage, a delivery person exited it at 09:17 to drop
> off a package, reversed out and departed at 09:20. 16:40–16:50 [driveway/main_gate] — pulled in and
> parked at 16:40, a person in work clothing loaded a toolbox at 16:45, departed through the main gate
> at 16:50.

That answer is reconstructed live from the indexed frames + event log via retrieval, not pre-written.

---

## 6. Testing

16 automated tests (`vitest`, all passing), deliberately written **without any network call** — they
test the deterministic logic (aggregation, alert rules, index filters) against hand-built fixtures,
which is exactly the kind of test the assignment's own examples point at:

- *logs the truck correctly and merges the two visits into one entity, entered twice* — the brief's own
  example, asserted directly: one vehicle entity, 2 occurrences, correct enter times.
- *keeps one occurrence across a zone change within the same visit* — a truck moving from the driveway
  to the main gate mid-visit must stay *one* occurrence, not fragment into two.
- *does not merge two different people who are simultaneous in different zones* — a mail carrier and a
  landscaper, minutes apart in different zones, must **not** collapse into one entity (the regression
  test for the first bug described below).
- *raises a critical loitering alert at midnight* — the brief's other named example, asserted directly,
  including that it comes back `critical` (not `warning`) because the frame's own lighting reads night.
- *raises no alert for routine, brief daytime visitors* — a system that cries wolf on a mail carrier is
  worse than one that misses things.
- *raises suspicious_vehicle and perimeter_night_activity* for an unknown vehicle + people at night, and
  *never flags the resident's own known vehicle as suspicious* — the positive and negative case for the
  same rule.
- *raises a warning safety alert on low battery* / *raises no alert when battery is healthy* — the
  safety (not security) alert path, and its negative case.
- *flags a recurring entity as informational, not as a security alert*.
- Four index-query tests (by zone, by time range, by object keyword, by semantic similarity — the last
  with the embedding call mocked out, so the test is deterministic and free).

**Two examples of actually testing dynamic/emergency behavior, not just unit tests, found by running the
pipeline and reading its real output rather than trusting it:**

1. After the first full run, I inspected the generated events and found the "suspicious sedan at the
   fence" had fragmented into **two separate entities** ("sedan" and "dark sedan") purely because Gemini
   mentioned the vehicle's color in one frame and dropped it in the next. I rewrote the entity-matching
   algorithm to use zone-continuity *or* description-similarity for merging nearby sightings, re-ran it,
   and in doing so **caused a second bug**: an unrelated car just passing by on the street got merged
   into the fence incident two hours later, because both were generically "sedan." Fixed by switching
   the similarity measure from `overlap/min(len)` to a proper Jaccard index (`intersection/union`),
   which stops a bare, generic description from trivially matching everything.
2. After consolidating to TypeScript and re-running the offline build (§8), the same vehicle showed up
   as two entities again - "blue Ford F150" and "blue Ford F-150" - because Gemini used a hyphen in two
   of the frames' captions this time and my tokenizer split on whitespace only, so "F-150" and "F150"
   never matched. Separately, every alert's displayed timestamp was shifted by several hours (22:35
   showed as 17:05): `new Date("2026-12-09T22:35:00").toISOString()` silently reinterprets a
   timezone-less string as local time, then re-emits it as UTC - a real round-trip bug, not a display
   quirk, since it also corrupted gap/duration math downstream. Fixed by normalizing punctuation before
   tokenizing, and by forcing UTC interpretation on every parse of these wall-clock strings (`lib/
   dateUtil.ts`) instead of letting `Date` guess the timezone. Both are now regression-tested.

**Testing against a real, unrelated video I didn't author.** After the live upload feature shipped, I
downloaded an actual stock clip (a person in a balaclava creeping through a dark house) to test it as an
outside user would - not one of the clips used to build the demo day. The full pipeline (frame
extraction → Gemini vision → entity aggregation → alert rules → merge into the dashboard) ran correctly
end to end: one continuous "person in black balaclava" entity across 6 frames, correctly *zero* alerts
(a 16-second clip never crosses even the 5-minute night-loitering threshold - that's the rule working as
designed, not a miss). What this test surfaced instead was an architectural gap, not a logic bug: the
"Ask the Agent" chat runs as a server route and has no access to the browser's `localStorage`, so it
could answer questions about the demo day but had no way to know an uploaded video existed at all. Fixed
by having the client send the local upload's frames/events/alerts along with each question; the agent
now correctly answers "what did you find in the video I uploaded?" by name, distinct from the demo day's
data (verified live, with a headless browser, against that same downloaded clip).

---

## 7. Reasoning about scale

This prototype runs one property, one drone, ~30 frames/day, as a script I ran by hand. Here's what
changes at real scale, and why the current shape survives the jump:

- **Ingestion.** Telemetry would move from a simulated list to an MQTT/webhook stream into a queue
  (Kafka/SQS); video would be sampled at the edge (on the drone or a dock-side gateway) and uploaded to
  object storage (S3) rather than processed synchronously.
- **Perception cost is the real bottleneck, not compute.** Calling a VLM on every single frame of an
  empty, unchanging scene is wasteful at fleet scale. A cheap on-device motion/change detector should
  gate which frames even reach the VLM — this prototype's "perceive everything" approach is correct for
  a 30-frame demo and wrong for a 24/7 feed; the fix is a pre-filter stage ahead of the perception step
  shown in the diagram, not a redesign of it.
- **The perception → facts → rules separation is what makes this scale safely.** Because alerting is
  deterministic TypeScript over structured JSON, it doesn't get slower or less predictable as volume
  grows — it's the perception step (already isolated, already retried/fallback-chained) that scales
  horizontally behind a queue.
- **Storage** moves from a JSON file to Postgres (structured facts, partitioned by property/date) +
  object storage/CDN for frames + a real vector index (pgvector or a managed vector store) once frame
  counts move from dozens to millions and brute-force cosine search (fine at 32 frames) stops being
  fine.
- **Serving stays architecturally identical** — the dashboard and the RAG-based Q&A agent don't change
  shape, only their backing store (Postgres + a real vector index instead of a JSON file). That's the
  payoff of keeping ingestion and serving decoupled from day one.
- **Alert delivery** moves from "open the dashboard" to push (SMS/webhook/mobile push) for critical
  severity — at one property that's a nice-to-have; at fleet scale it's the entire point.

---

## 8. AI tool usage

This was built end-to-end in a single Claude Code session, working from a conversational brief rather
than a spec I wrote first, and it went through a real revision cycle driven by my feedback, not just a
single pass. Specifics:

- Before any code, I was asked (and answered) four direct decisions that shaped everything downstream:
  hosted VLM vs. local models (chose hosted, to avoid shipping local model weights to a deployed Vercel
  app), which provider (Gemini, for the genuinely-free tier), deployment target (Vercel, via a GitHub
  repo I pushed to), and video sourcing (a real stock clip, found and vetted live rather than assumed).
- Claude Code wrote effectively all of the implementation, and did its own verification rather than
  assuming the first version worked: it ran the pipeline, read the actual output, caught bugs by
  inspecting results (not by being told about them), and drove a headless browser (Playwright) against
  the running dev server to screenshot every page and confirm the UI actually rendered end-to-end,
  rather than asserting it would.
- **The first full version split the implementation along the offline/live line: Python for the batch
  dataset builder, TypeScript for the live upload path.** It worked, but I pushed back hard on it once I
  saw it described that way in the README - "two different pipelines" was, in my words, something I
  hated about the design, because it meant the perception prompt, the entity-matching algorithm, and the
  alert rules each existed twice. That's not a style nitpick: it's exactly the kind of thing that lets a
  bug get fixed in one place and silently persist in the other.
- Claude Code's response was to actually consolidate, not to argue for keeping the split: it ported the
  scenario data, telemetry simulation, and all alert rules to TypeScript, rewrote the offline builder as
  a Node script importing the same `web/lib/` modules the live path uses, deleted the Python
  implementation, and ported the test suite from pytest to vitest against the unified code - then
  re-ran everything and caught two more real bugs in the process (a tokenization mismatch and a
  timezone bug, both in §6) that only surfaced because the consolidation forced a full re-run.
- In the same feedback round, I also asked for the "Analyze Your Video" feature to not be a dead-end
  side demo: a hardcoded frame count that didn't scale with clip length, and results that disappeared
  instead of showing up anywhere else. Claude Code made the sampling scale with clip duration, added a
  `localStorage`-backed merge so an uploaded video's frames/events/alerts actually appear across
  Overview/Frame Log/Events/Alerts, and was explicit about the real constraint behind why that's
  per-browser rather than shared: the deployed app has no database, by design, for a dataset this small
  (§2, §9).
- I also asked for a real rendered architecture diagram, not ASCII art; it was built as hand-written SVG
  rendered through a headless browser to a PNG, checked visually, and re-rendered a second time after
  the consolidation above to reflect the new one-implementation shape rather than the old split.
- A third feedback round: I uploaded a real stock video (unrelated to anything used in building the
  demo) and reported that it showed up in the Frame Log but not in Events, Alerts, or Ask the Agent.
  Claude Code didn't take that at face value - it found and downloaded the exact clip I'd named (via a
  headless browser intercepting the real network request, since the file wasn't directly linked on the
  page), ran it through the actual live pipeline, and reported back precisely: Events/Alerts were
  already correct (zero alerts on a 16-second clip is the loitering rule working, not a bug), but "Ask
  the Agent" was a genuine, 100%-reproducible gap - a server route with no access to browser
  `localStorage`. It fixed that specific thing rather than over-correcting everything, and verified the
  fix the same way (headless browser, asking the agent about that exact clip, reading the actual answer
  back) rather than assuming the code change worked.
- **New to me:** embeddings-based semantic search and the RAG pattern (retrieve-then-generate) were
  new; I had Claude Code explain the approach (brute-force cosine over Gemini embeddings) before it
  implemented it, specifically so I could explain it myself in the walkthrough rather than just ship
  it.

---

## 9. Next steps

- **Real entity re-identification.** Replace text-signature matching with appearance embeddings (crop
  the detected object, embed it, compare across frames) — the honest limitation called out in §3/§6.
- **Edge pre-filtering** before the VLM call, to make the perception stage affordable at
  continuous-feed scale (§7).
- **A real shared database for "Analyze Your Video" results.** Right now a merged upload lives in the
  uploader's own browser (`localStorage`) - the honest, no-new-infrastructure choice for a stateless
  Vercel deployment with no database, but it means two different visitors don't see each other's
  uploads. The natural next step is a managed store (Postgres, or Vercel KV/Blob) written to from
  `/api/analyze-frame` so an uploaded video's results become genuinely shared, not just locally merged.
- **Push notifications** for critical alerts instead of dashboard-only.
- **Human-in-the-loop confirmation** on critical alerts (a one-tap "false alarm" that feeds back into
  rule thresholds over time).
- **Multi-property/multi-drone** dashboard view, once the storage layer moves to Postgres.
