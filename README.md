# Drone Security Analyst Agent

A prototype built for the FlytBase Agentic AI Engineer hiring assignment: an agent that watches a
property through a docked drone, makes sense of its telemetry and video, logs what it sees with
context, raises alerts when something needs attention, and answers follow-up questions about the day.

**Live app:** https://flyt-base-eight.vercel.app/
**Full report:** [`REPORT.md`](./REPORT.md) (feature spec, architecture, assumptions, testing, results, scaling)

---

## Important: what's real vs. simulated in the demo data

The dashboard you land on (Overview / Frame Log / Events / Alerts) shows **one authored demo day**,
built offline by the Python pipeline in `pipeline/`. It is a deliberate **hybrid**, and the UI tags
each frame so you can tell which is which:

- **9 frames tagged "real video"** (zone = Garage, timestamps 14:32:xx) are genuinely extracted from
  a real downloaded video clip and sent through the actual Gemini vision model — those captions are
  not written by me, they're the model's real output on real pixels.
- **The other ~23 frames** (vehicle visiting twice, the midnight loitering person, the suspicious
  sedan, the mail carrier, etc.) are **simulated**: short text descriptions I wrote (e.g. "A blue Ford
  F150 pickup truck pulls into the driveway...") standing in for what a camera would have seen. The
  assignment brief explicitly calls this out as the expected baseline ("Simulate video frames with
  text descriptions") — there's no licensed stock footage of an actual nighttime intruder to test
  against, so the alert-worthy scenarios are authored, not sourced.

Both kinds of frame flow through the **exact same pipeline** from that point on (Gemini turns both
into the same structured JSON, the same event-aggregation and alert-rule code runs over both) — the
hybrid proves the vision half works on genuine video while keeping full control over which security
scenarios get tested. This is explained in more depth in `REPORT.md` §3 (Assumptions).

**If you want to see it analyze a video that didn't come from me:** use the **"Analyze Your Video"**
page in the live app (or run it locally — see below). It runs the same Gemini-based frame-by-frame
analysis live, in your browser, on any video file you upload. It's a separate, simpler code path from
the demo dashboard (see `web/app/analyze/`) — the main dashboard reads a precomputed file and doesn't
process uploads; "Analyze Your Video" is the actual live pipeline.

---

## Architecture

```
Telemetry (simulated)        Video frames (real clip + authored text seeds)
        │                                   │
        └─────────────┬─────────────────────┘
                       ▼
          PERCEPTION (Gemini 2.5 Flash, + fallback models)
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
   + /api/chat → RAG Q&A over the demo day
   + /analyze → live upload-your-own-video path
```

The **offline half** (Python, batch) does the expensive work once and writes a static data bundle.
The **online half** (Next.js, Vercel) is a read-mostly dashboard over that bundle, plus two dynamic
endpoints: the Q&A chat (`/api/chat`) and the live video analyzer (`/api/analyze-frame`). This split
is explained in full in `REPORT.md` §2 and §7 (why it scales).

---

## Repository layout

```
pipeline/                   Python offline pipeline — builds the demo day's data bundle
  src/
    scenario.py              The authored day: patrols, zones, timestamps, text seeds for synthetic frames
    real_frames.py           Extracts JPEG frames from the real video clip (OpenCV)
    gemini_client.py         REST client for Gemini (generateContent, embedContent) with model-fallback + retries
    perceive.py               Turns one frame (image OR text seed) into structured JSON via Gemini
    telemetry.py              Simulates GPS/altitude/battery telemetry aligned to frame timestamps
    events.py                 Aggregates frame-level sightings into entities with enter/exit occurrences
    alert_rules.py            Four deterministic alert rules over the structured facts
    indexing.py               Frame index: filter by time/zone/keyword + semantic (embedding) search
    summarize.py              One-sentence video summary + daily narrative (Gemini text generation)
    build_dataset.py          Orchestrates all of the above → writes web/data/*.json + web/public/frames/*.jpg
  tests/                      15 pytest tests against hand-built fixtures (no network calls)
  data/                       Local working data (raw video, extracted frames, output bundle) — gitignored except what's needed

web/                         Next.js 16 dashboard, deployed on Vercel
  app/
    page.tsx                  Overview: stats, daily narrative, video summary, alert/event previews
    logs/page.tsx             Frame Log: every frame, filterable by zone/time/keyword
    events/page.tsx           Entity Events: recurring vehicles/people with every occurrence
    alerts/page.tsx           Alerts: severity, message, recommended action
    ask/page.tsx              "Ask the Agent": RAG chat over the demo day's data
    analyze/page.tsx          "Analyze Your Video": upload any video, see it analyzed live
    api/chat/route.ts         Server route: embeds the question, retrieves relevant frames, asks Gemini
    api/analyze-frame/route.ts  Server route: analyzes ONE uploaded frame via Gemini vision (called per frame)
  lib/
    data.ts                   Reads the precomputed bundle.json / embeddings.json (server-side, fs)
    gemini.ts                 TypeScript twin of pipeline/src/gemini_client.py (REST, retries, fallback)
    aggregate.ts              Lightweight TS port of events.py/alert_rules.py, used by the live analyzer
    types.ts / format.ts      Shared types and formatting helpers
  components/                 Nav, FrameCard, SeverityBadge, StatTile, FrameLogClient, ChatClient, VideoAnalyzer
  data/                       bundle.json + embeddings.json (the published demo-day data, read server-side)
  public/frames/              The real video's extracted JPEG thumbnails (served to the client)

REPORT.md                    The written assignment report (feature spec through next steps)
```

---

## How it works, end to end

1. **`scenario.py`** is the one file where I, as the simulation designer, wrote down the day's ground
   truth: 9 drone patrols (short sorties, not continuous flight — a docked drone has finite battery),
   each with a zone and either a real-video frame reference or a short text seed describing what the
   camera saw. This is deliberately separate from perception: the seeds describe *observable behavior*
   ("a person in a dark hoodie is standing near the main gate, not moving"), never a verdict
   ("suspicious person") — that judgment is the rule engine's job alone.
2. **`perceive.py`** sends every frame (real JPEG or text seed) to Gemini with one prompt, asking for a
   strict JSON shape: a caption, a list of objects (category/subtype/color/make-model guess), people
   and vehicle counts, behavior, and lighting. Same schema whether the input was a photo or a sentence.
3. **`telemetry.py`** fabricates GPS/altitude/battery/speed readings aligned to the same timestamps,
   so each frame also has drone state attached (and so the battery-safety alert has something to key
   off of).
4. **`events.py`** aggregates frame-level sightings into entities. This is the part that answers "did
   this truck come back?" — it's a two-stage heuristic (continuity by zone-or-description-similarity,
   then recurrence grouping by Jaccard similarity on description text) because there's no real
   re-identification model here; `REPORT.md` §6 walks through a real bug this surfaced (two unrelated
   cars briefly merging into one "entity") and how it was fixed.
5. **`alert_rules.py`** is plain, deterministic Python — no LLM call on this path at all. Four rules
   (loitering, suspicious vehicle, perimeter night activity, low-battery safety) run over the
   structured facts from steps 2–4. Keeping judgment out of the LLM's hands is what makes "alert
   raised at midnight" a thing you can write a unit test for.
6. **`indexing.py`** embeds every frame's caption (Gemini embeddings, 3072-dim) for semantic search, on
   top of plain filters by time/zone/keyword.
7. **`build_dataset.py`** runs 1–6 and writes everything to `web/data/bundle.json` (+
   `embeddings.json`) and copies the real video's thumbnails into `web/public/frames/`. This is a
   one-time batch job — re-run it whenever `scenario.py` or the source video changes.
8. The **Next.js app** reads that bundle at request time (Server Components, plain `fs.readFileSync` —
   no database for a dataset this size) for the Overview/Logs/Events/Alerts pages, and has two live
   endpoints: `/api/chat` (retrieval-augmented Q&A over the same bundle) and `/api/analyze-frame` (the
   live, upload-your-own-video path, which does NOT touch the precomputed bundle at all — it runs
   fresh perception on whatever you upload, in your browser session only).

---

## Running it yourself

### Prerequisites
- Python 3.11+, Node 20+
- A free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### Re-running the offline pipeline (e.g. to swap in a different video or edit the scenario)

```bash
cd pipeline
python -m venv .venv && source .venv/Scripts/activate   # or .venv/bin/activate on macOS/Linux
pip install -r requirements.txt

# put your own clip at pipeline/data/raw_video.mp4, and/or edit src/scenario.py
# to point its real_video frame_offsets at your clip, or edit the synthetic seeds

echo "GEMINI_API_KEY=your-key-here" > .env

python -m pytest tests/ -v          # 15 tests, no network/API calls needed
python -m src.build_dataset         # re-runs perception end to end, writes web/data/ and web/public/frames/
```

This makes real Gemini API calls (roughly one per frame + one per frame for embeddings + a couple for
summaries) — cheap on the free tier, but not instant for ~30 frames.

### Running the dashboard locally

```bash
cd web
npm install
echo "GEMINI_API_KEY=your-key-here" > .env.local   # needed for /api/chat and /api/analyze-frame
npm run dev
# open http://localhost:3000
```

### Deploying

The live app is deployed on Vercel, connected to this repo's `main` branch (**Root Directory** is set
to `web` in the Vercel project settings, since this is a monorepo). Pushing to `main` redeploys it
automatically. The only required environment variable on Vercel is `GEMINI_API_KEY`.

---

## Using the live app

- **Overview** — the day's stats, the AI-generated daily narrative, the real video's one-sentence
  summary, and previews of alerts/recurring vehicles.
- **Frame Log** — every frame from the demo day, filterable by zone, time range, and a free-text
  keyword (searches captions and detected objects — try "truck" or "blue").
- **Events** — entities (vehicles/people) aggregated across the day, each with every occurrence
  (enter/exit time, zone, duration).
- **Alerts** — the five alerts the rule engine raised, with severity and a recommended action.
- **Ask the Agent** — natural-language Q&A over the demo day (e.g. "show all truck events", "was
  there any alert at night?"). Answers are grounded in the actual indexed data via retrieval, not
  freely generated.
- **Analyze Your Video** — upload any video file; it's sampled client-side into a handful of frames
  (via an HTML canvas, no server-side video processing needed), each sent to Gemini vision for a real
  analysis, with a simple live summary of recurring subjects and possible loitering built on top. This
  is the page to use if you want to see the agent reason over footage that isn't the pre-baked demo.

---

## Testing

```bash
cd pipeline && python -m pytest tests/ -v
```

15 tests, all against hand-built fixtures (no API calls — fast and deterministic), covering the exact
behaviors the assignment calls out by name: `test_truck_logged_correctly_and_entered_twice`,
`test_alert_raised_at_midnight_for_loitering`, plus the negative cases (no alert for routine daytime
visitors, the resident's own truck never flagged as "suspicious"), the index's filter/search functions,
and a regression test for the entity-merging bug described in `REPORT.md`.

---

## Further reading

See [`REPORT.md`](./REPORT.md) for the full write-up: feature spec, the reasoning behind every tool
choice, concrete results, the testing story (including a real bug found and fixed), how this would
scale past one property, and what AI tools did versus what required direction.
