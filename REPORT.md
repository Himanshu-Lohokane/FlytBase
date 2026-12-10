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

The system is split into two halves that run on different cadences, which is the single most
important architectural decision in this prototype:

**Offline/batch half** (Python, `pipeline/`) — runs once per patrol (or once per day in this
prototype), does all the expensive work, and writes a static data bundle. **Online/serving half**
(Next.js on Vercel, `web/`) — a read-mostly dashboard over that bundle, plus two live endpoints: the
Q&A agent (retrieval + one bounded LLM call per question) and a separate live video-upload analyzer.

```
Telemetry (simulated)        Video frames (real clip + authored text seeds)
        │                                   │
        └─────────────┬─────────────────────┘
                       ▼
          PERCEPTION (Gemini 2.5 Flash)
   one call per frame → structured JSON:
   { caption, objects[], people_count,
     vehicle_count, behavior, lighting }
   (perception reports facts only — never "suspicious")
                       ▼
          ENTITY AGGREGATION (deterministic Python)
   frame sightings → occurrences → events
   "blue Ford F150 — seen 2× today"
                       ▼
          ALERT RULES (deterministic Python)
   loitering · suspicious vehicle · perimeter
   night-activity · telemetry/battery safety
                       ▼
          INDEX  (bundle.json + embeddings.json)
   queryable by time / zone / object keyword /
   semantic similarity (brute-force cosine)
                       ▼
   ──────────────── hand-off: static JSON + JPEGs ────────────────
                       ▼
          NEXT.JS DASHBOARD (Vercel)
   Overview · Frame Log · Events · Alerts
   + /api/chat → embed question → retrieve
     top-k frames + all events/alerts → one
     Gemini call → cited, grounded answer
   + /analyze → separate live path: upload a
     video, extract frames client-side, same
     perception step runs fresh, no batch step
```

**Why split it this way.** Alerting on live video is latency-sensitive but the *judgment* behind an
alert shouldn't be. By doing perception once (batch) and keeping the rule engine deterministic, I get:
(1) alerts that are reproducible and unit-testable without hitting an LLM, (2) a dashboard that stays
fast and cheap to serve (Vercel, static-ish reads) regardless of how expensive the VLM call was
upstream, and (3) a clean seam for scaling the ingestion side independently of the serving side (§7).

**Data pipeline.** `pipeline/src/scenario.py` defines one authored day of patrols (times, zones, what
the camera saw) → `real_frames.py` / `perceive.py` turn each frame (real JPEG or text seed) into
structured JSON via Gemini → `telemetry.py` simulates GPS/altitude/battery aligned to the same
timestamps → `events.py` aggregates frame-level sightings into entities with enter/exit occurrences →
`alert_rules.py` evaluates deterministic rules over those structured facts → `indexing.py` builds the
semantic index → `build_dataset.py` orchestrates all of it into `bundle.json` + `embeddings.json`,
published into `web/data/` and `web/public/frames/`.

**Storage.** For this prototype's scale (32 frames/day, one property), a JSON bundle *is* the database
— no infrastructure to stand up, trivially inspectable, and fast enough that the dashboard needs zero
client-side loading states. §7 covers exactly where this breaks and what replaces it.

**Alerting.** Four rule families, all operating on structured facts, none of them calling an LLM:
`rule_loitering` (person occurrence ≥ threshold minutes, stricter at night), `rule_suspicious_vehicle`
(unrecognized vehicle + perimeter zone + after hours), `rule_perimeter_night_activity` (clusters of
person-sightings in perimeter zones at night, catching groups even when no single entity's occurrence
alone crosses the loitering threshold), and `rule_telemetry_safety` (drone returns with low battery —
a *safety* alert, not a security one, per the brief).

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
from both Python and TypeScript rather than pulling in `google-generativeai` or similar. The REST
contract is the stable surface; a Node *and* a Python SDK would mean two dependencies to keep in sync
for one API.

**Deterministic rules, not an LLM, for alerting.** I could have asked Gemini "is this suspicious?"
directly. I didn't, on purpose: an LLM's judgment call isn't reproducible, isn't unit-testable in the
way the assignment asks for ("alert raised at midnight"), and burying the actual decision logic inside
a prompt makes it un-auditable. Perception (Gemini) reports facts; `alert_rules.py` is the only place
that turns facts into a verdict, and it's plain Python I can write a test against.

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
> 09:15–09:20, Driveway (4.8 min) · 16:40–16:50, Driveway→Main Gate (10.5 min)

**Alert log (also matching the brief's own example almost verbatim):**

| Severity | Type | Time | Message |
|---|---|---|---|
| Critical | suspicious_vehicle | 22:35 | Unrecognized vehicle (dark sedan) near perimeter west after hours, 22:35–22:47 |
| Critical | loitering | 22:38 | Person loitering near perimeter west, 22:38–22:47 (9 min) |
| Critical | perimeter_night_activity | 22:38 | 2 unidentified person(s) near perimeter west at night |
| Critical | loitering | 00:10 | **Person loitering near main gate, first seen 00:10, still present at 00:29 (20 min)** |
| Warning | telemetry_safety | 03:00 | Drone returned from patrol P9 with low battery (18%) |

**Frame description, real video (patrol P4, garage zone):** *"Low-angle view of an underground parking
garage with an overhead gate on the left and illuminated concrete ceiling structures in the
background."* — genuinely produced by the vision model from the actual extracted JPEG, not scripted.

**One-sentence video summary (brownie point):** *"The video shows a static, low-angle view of an empty
underground parking garage illuminated by overhead lights throughout the duration of the clip."*

**Daily narrative, generated from the full day's structured log** (not hand-written): *"Good day. Your
property experienced a mix of routine daytime activities and notable nighttime security events.
Daytime hours proceeded normally with standard deliveries arriving at 09:15 and 12:00, lawn maintenance
occurring in the backyard at 12:03, and authorized work being completed via a blue Ford F150 truck
departing at 16:50. ... However, late-night hours required critical security intervention starting at
22:35 when a dark sedan parked outside the perimeter west zone ... Please review the perimeter west
and main gate camera footage regarding these late-night visitors, and note that drone patrol P9
returned with a low battery of 18 percent requiring dock maintenance."*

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

15 automated tests (`pytest`, all passing), deliberately written **without any network call** — they
test the deterministic logic (aggregation, alert rules, index filters) against hand-built fixtures,
which is exactly the kind of test the assignment's own examples point at:

- `test_truck_logged_correctly_and_entered_twice` — the brief's own example, asserted directly: one
  vehicle entity, 2 occurrences, correct enter times.
- `test_occurrence_spans_zone_change_within_same_visit` — a truck moving from the driveway to the main
  gate mid-visit must stay *one* occurrence, not fragment into two.
- `test_distinct_simultaneous_people_are_not_merged` — a mail carrier and a landscaper, minutes apart in
  different zones, must **not** collapse into one entity (this is the regression test for the bug
  described below).
- `test_alert_raised_at_midnight_for_loitering` — the brief's other named example, asserted directly,
  including that it comes back `critical` (not `warning`) because it's night.
- `test_no_loitering_alert_for_brief_daytime_visitors` — the inverse: routine, brief visits must raise
  **zero** alerts (a system that cries wolf on a mail carrier is worse than one that misses things).
- `test_suspicious_vehicle_alert_for_unknown_vehicle_at_perimeter_at_night` /
  `test_known_vehicle_is_never_flagged_suspicious` — the resident's own truck must never trigger the
  "unrecognized vehicle" rule, even if it were hypothetically near a perimeter zone at night.
- `test_low_battery_raises_safety_alert` / `test_healthy_battery_raises_no_alert` — the safety (not
  security) alert path, and its negative case.
- Four index-query tests (by zone, by time range, by object keyword, by semantic similarity — the last
  with the embedding call mocked out, so the test is deterministic and free).

**An example of actually testing dynamic/emergency behavior, not just unit tests:** after the first
full pipeline run, I manually inspected the generated events and found the "suspicious sedan at the
fence" had fragmented into **two separate entities** ("sedan" and "dark sedan") purely because Gemini
mentioned the vehicle's color in one frame and dropped it in the next. I diagnosed it, rewrote the
entity-matching algorithm to use zone-continuity *or* description-similarity for merging nearby
sightings, re-ran it, and in doing so **caused a second bug**: an unrelated car just passing by on the
street at 20:03 got merged into the same entity as the fence incident two hours later, because both
were generically "sedan." I fixed that by switching the similarity measure from `overlap/min(len)` to a
proper Jaccard index (`intersection/union`), which stops a bare, generic description from trivially
matching everything. All of this is captured as regression tests so it can't silently regress.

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
  deterministic Python over structured JSON, it doesn't get slower or less predictable as volume grows
  — it's the perception step (already isolated, already retried/fallback-chained) that scales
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
than a spec I wrote first. Specifics:

- Before any code, I was asked (and answered) four direct decisions that shaped everything downstream:
  hosted VLM vs. local models (chose hosted, to avoid shipping local model weights to a deployed Vercel
  app), which provider (Gemini, for the genuinely-free tier), deployment target (Vercel, via a GitHub
  repo I pushed to), and video sourcing (a real stock clip, found and vetted live rather than assumed).
- Claude Code wrote effectively all of the implementation — the Gemini REST clients (Python +
  TypeScript), the perception prompts and JSON schema, the entity-aggregation algorithm, all four alert
  rules, the semantic index, the Next.js dashboard, the RAG chat endpoint, and all 15 tests.
- It also did its own verification rather than assuming the first version worked: it ran the pipeline,
  read the actual output, caught the sedan entity-fragmentation bug by inspecting results (not by being
  told about it), diagnosed the root cause, fixed it, and in fixing it found and fixed a second
  regression it had introduced — all documented above in §6 as the actual debugging trail, not a
  cleaned-up version of it.
- It also drove a headless browser (Playwright) against the running dev server to screenshot every page
  and confirm the UI actually rendered and the chat feature actually worked end-to-end, rather than
  asserting it would.
- After the first deployed pass, real feedback changed the scope: the dashboard's demo data was
  mistaken for the only thing the system could do, and there was no way to actually run it against an
  outside video. That led directly to building the separate "Analyze Your Video" live-upload path (a
  real second code path, not a relabeling of the demo) and to writing this report and `README.md` as
  files in the repo instead of only as a Claude-hosted doc link.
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
- **Persist "Analyze Your Video" sessions** (currently a one-off, in-memory result per upload) into the
  same indexed/queryable store the demo dashboard uses, instead of a separate ephemeral view.
- **Push notifications** for critical alerts instead of dashboard-only.
- **Human-in-the-loop confirmation** on critical alerts (a one-tap "false alarm" that feeds back into
  rule thresholds over time).
- **Multi-property/multi-drone** dashboard view, once the storage layer moves to Postgres.
