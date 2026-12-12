# Drone Security Analyst Agent

A prototype built for the FlytBase Agentic AI Engineer hiring assignment: an agent that watches a
property through a docked drone, makes sense of its telemetry and video, logs what it sees with
context, raises alerts when something needs attention, and answers follow-up questions about the day.

**Live app:** https://flyt-base-eight.vercel.app/
**Full report:** [`REPORT.md`](./REPORT.md) (feature spec, architecture, assumptions, testing, results, scaling)

---

## Important: what's real vs. simulated in the demo data

The dashboard you land on (Overview / Frame Log / Events / Alerts) shows **one authored demo day**,
built offline by `web/scripts/build-dataset.ts`. It is a deliberate **hybrid**, and the UI tags each
frame so you can tell which is which:

- **9 frames tagged "real video"** (zone = Garage, timestamps 14:32:xx) are genuinely extracted from
  a real downloaded video clip and sent through the actual Gemini vision model — those captions are
  not written by me, they're the model's real output on real pixels.
- **The other ~23 frames** (vehicle visiting twice, the midnight loitering person, the suspicious
  sedan, the mail carrier, etc.) are **simulated**: short text descriptions I wrote (e.g. "A blue Ford
  F150 pickup truck pulls into the driveway...") standing in for what a camera would have seen. The
  assignment brief explicitly calls this out as the expected baseline ("Simulate video frames with
  text descriptions") — there's no licensed stock footage of an actual nighttime intruder to test
  against, so the alert-worthy scenarios are authored, not sourced.

Both kinds of frame flow through the **exact same perception/aggregation/alerting code** from that
point on — the hybrid proves the vision half works on genuine video while keeping full control over
which security scenarios get tested. This is explained in more depth in `REPORT.md` §3 (Assumptions).

**If you want to see it analyze a video that didn't come from me:** use the **"Analyze Your Video"**
page in the live app (or run it locally — see below). It uploads your video, samples frames from it in
your browser, and sends each through the same Gemini perception step the offline build uses. The
result is **merged live into Overview / Frame Log / Events / Alerts for your browser** (via
`localStorage` — see "What's real vs. simulated," above, on why there's no shared database yet).

---

## Architecture

![Architecture and data flow diagram](./docs/architecture.png)

**One TypeScript implementation (`web/lib/`), two entry points — not two pipelines.** An earlier
version of this ran the offline dataset build in Python and the live upload path in TypeScript, which
meant the perception prompt, the entity-aggregation algorithm, and the alert rules were each written
twice. That's a real correctness risk (a bug fixed in one language can silently survive in the other),
and it's exactly what got consolidated: both the offline builder (`scripts/build-dataset.ts`) and the
live analyzer (`components/VideoAnalyzer.tsx` → `/api/analyze-frame`) now import the same
`perception.ts`, `aggregate.ts`, and `alertRules.ts`. Only the input source (a pre-recorded scenario
vs. an uploaded file) and the cadence (batch vs. per-request) differ. See `REPORT.md` §2 for the full
reasoning, including what changed and why.

The **offline entry point** does the expensive work once (one Gemini call per frame) and writes a
static data bundle. The **online/serving half** (Next.js, Vercel) is a read-mostly dashboard over that
bundle, plus two dynamic endpoints: the Q&A chat (`/api/chat`) and the live video analyzer
(`/api/analyze-frame`, one Gemini call per uploaded frame, called from the browser).

---

## Repository layout

```
web/                          Next.js 16 app - the whole project (deployed on Vercel)
  lib/                         The shared core - ONE implementation, used by both entry points
    scenario.ts                 The authored demo day: patrols, zones, timestamps, text seeds
    telemetry.ts                 Simulates GPS/altitude/battery telemetry aligned to frame timestamps
    gemini.ts                    REST client for Gemini (generateContent, embedContent), model-fallback + retries
    perception.ts                The vision/text perception prompt + JSON schema (facts only, no verdicts)
    aggregate.ts                  Frame sightings -> occurrences -> entity events, deterministic
    alertRules.ts                 Four alert rules (loitering, suspicious vehicle, perimeter-night, battery safety)
    indexing.ts                   Filter by time/zone/keyword + semantic (embedding) search
    dateUtil.ts                   UTC-safe parsing for the scenario's naive wall-clock timestamps
    mergeUpload.ts / useUserUpload.ts / localStore.ts   Client-side merge of an uploaded video into the dashboard
    data.ts                       Reads the precomputed bundle.json / embeddings.json (server-side, fs)
  scripts/
    build-dataset.ts             Entry point 1 (offline): runs the whole day through lib/, writes web/data/*.json
  app/
    page.tsx                     Overview: stats, daily narrative, video summary, alert/event previews
    logs/page.tsx                 Frame Log: every frame, filterable by zone/time/keyword
    events/page.tsx                Entity Events: recurring vehicles/people with every occurrence
    alerts/page.tsx                 Alerts: severity, message, recommended action
    ask/page.tsx                     "Ask the Agent": RAG chat over the demo day's data
    analyze/page.tsx                  Entry point 2 (live): upload any video, see it analyzed and merged in
    api/chat/route.ts                  Embeds the question, retrieves relevant frames, asks Gemini
    api/analyze-frame/route.ts          Analyzes ONE uploaded frame via Gemini vision (called per frame)
  components/                   Nav, FrameCard, SeverityBadge, StatTile, ChatClient, VideoAnalyzer, and
                                  FrameLogClient/EventsClient/AlertsClient/OverviewClient (each merges the
                                  local upload into its page's server-fetched data)
  data/                          bundle.json + embeddings.json (the published demo-day data, read server-side)
  public/frames/                  The real video's extracted JPEG thumbnails (served to the client)
  tests/                         16 vitest tests against hand-built fixtures (no network calls)

docs/architecture.png         The rendered architecture/data-flow diagram embedded above
REPORT.md                     The written assignment report (feature spec through next steps)
```

---

## How it works, end to end

1. **`scenario.ts`** is the one file where I, as the simulation designer, wrote down the day's ground
   truth: 9 drone patrols (short sorties, not continuous flight — a docked drone has finite battery),
   each with a zone and either a real-video frame reference or a short text seed describing what the
   camera saw. This is deliberately separate from perception: the seeds describe *observable behavior*
   ("a person in a dark hoodie is standing near the main gate, not moving"), never a verdict
   ("suspicious person") — that judgment is the rule engine's job alone.
2. **`perception.ts`** (called from both entry points) sends every frame - a real JPEG or a text seed,
   offline; an uploaded video frame, live - to Gemini with one prompt, asking for a strict JSON shape:
   a caption, a list of objects (category/subtype/color/make-model guess), people and vehicle counts,
   behavior, and lighting. Same schema every time.
3. **`telemetry.ts`** fabricates GPS/altitude/battery/speed readings aligned to the demo day's frame
   timestamps, so the battery-safety alert has something to key off of (the live upload path has no
   telemetry, so that one rule simply doesn't fire there - see `REPORT.md` §2).
4. **`aggregate.ts`** turns frame-level sightings into entities. This is the part that answers "did
   this truck come back?" — a two-stage heuristic (continuity by zone-or-description-similarity, then
   recurrence grouping by Jaccard similarity on description text) because there's no real
   re-identification model here. It takes a `zoneIsInformative` flag because the two entry points need
   different continuity signals: the offline patrol day has real zones to lean on, a single uploaded
   clip has exactly one camera, so zone carries no information there. `REPORT.md` §6 walks through two
   real bugs this surfaced (an "F-150"/"F150" tokenization mismatch, and a timezone bug that shifted
   every alert's displayed time) and how they were fixed.
5. **`alertRules.ts`** is plain, deterministic TypeScript — no LLM call on this path at all. Rules
   (loitering, suspicious vehicle, perimeter night activity, low-battery safety, recurrence) run over
   the structured facts from steps 2–4. "Night" is read from each frame's own lighting classification,
   not a wall-clock hour, so severity decisions work the same way for the authored day and an arbitrary
   uploaded clip. Keeping judgment out of the LLM's hands is what makes "alert raised at midnight" a
   thing you can write a unit test for.
6. **`indexing.ts`** embeds every frame's caption (Gemini embeddings, 3072-dim) for semantic search, on
   top of plain filters by time/zone/keyword - used by both the Frame Log's filters and `/api/chat`'s
   retrieval step.
7. **Entry point 1 (offline):** `scripts/build-dataset.ts` runs 1–6 over the whole authored day and
   writes `web/data/bundle.json` + `embeddings.json`. One-time batch job — re-run it whenever
   `scenario.ts` or the source video changes.
8. **Entry point 2 (live):** uploading a video on `/analyze` samples frames in the browser (canvas, no
   server-side video processing), sends each to `/api/analyze-frame` (one Gemini call per frame, so
   every request stays short regardless of clip length), then runs the same `aggregate.ts`/
   `alertRules.ts` client-side and saves the result to `localStorage`.
9. The **Next.js dashboard** reads the offline bundle at request time (Server Components, plain
   `fs.readFileSync`) and merges in step 8's `localStorage` result on the client, so an uploaded video
   actually shows up across Overview/Frame Log/Events/Alerts for the browser that uploaded it - not
   just on the Analyze page.

---

## Running it yourself

### Prerequisites
- Node 20+
- A free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### Re-running the offline dataset build (e.g. to swap in a different video or edit the scenario)

```bash
cd web
npm install
echo "GEMINI_API_KEY=your-key-here" > .env.local

# to use a different real clip: extract a few JPEG frames from it (ffmpeg, or
# any tool you like) into web/public/frames/, and point scenario.ts's P4
# frames at the new filenames

npm run test              # 16 vitest tests, no network/API calls needed
npm run build:dataset     # re-runs perception end to end, writes web/data/*.json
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
to `web` in the Vercel project settings, since the app lives in that subfolder). Pushing to `main`
redeploys it automatically. The only required environment variable on Vercel is `GEMINI_API_KEY`.

---

## Using the live app

- **Overview** — the day's stats, the AI-generated daily narrative, the real video's one-sentence
  summary, and previews of alerts/recurring vehicles - plus anything you've analyzed via Analyze Your
  Video on this browser.
- **Frame Log** — every frame from the demo day (+ your uploads), filterable by zone, time range, and
  a free-text keyword (searches captions and detected objects — try "truck" or "blue").
- **Events** — entities (vehicles/people) aggregated across the day, each with every occurrence
  (enter/exit time, zone, duration).
- **Alerts** — the alerts the rule engine raised, with severity and a recommended action.
- **Ask the Agent** — natural-language Q&A over the demo day (e.g. "show all truck events", "was
  there any alert at night?") plus, if you've analyzed a video on this browser, that too ("what did
  you find in the video I uploaded?"). The client sends the local upload's data along with the
  question, since the server side has no access to your browser's `localStorage` otherwise. Answers
  are grounded in the actual indexed/uploaded data via retrieval, not freely generated.
- **Analyze Your Video** — upload any video file; it's sampled client-side into frames (scaled to the
  clip's length, not a fixed count), each sent to Gemini vision for a real analysis, with entities and
  loitering/recurrence alerts computed the same way the demo day's are. Results merge live into the
  rest of the dashboard for this browser.

---

## Testing

```bash
cd web && npm run test
```

16 tests (vitest), all against hand-built fixtures (no API calls — fast and deterministic), covering
the exact behaviors the assignment calls out by name: `truck logged correctly and entered twice`,
`alert raised at midnight`, plus the negative cases (no alert for routine daytime visitors, the
resident's own truck never flagged as "suspicious"), the index's filter/search functions, and
regression tests for the entity-merging bugs described in `REPORT.md`.

---

## Further reading

See [`REPORT.md`](./REPORT.md) for the full write-up: feature spec, the reasoning behind every tool
choice, concrete results, the testing story (including two real bugs found and fixed), how this would
scale past one property, and what AI tools did versus what required direction.
