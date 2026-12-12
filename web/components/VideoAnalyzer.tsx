"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { Frame } from "@/lib/types";
import { buildEvents } from "@/lib/aggregate";
import { buildAllAlerts } from "@/lib/alertRules";
import { saveUserUpload, getUserUpload, clearUserUpload, type UserUpload } from "@/lib/localStore";
import FrameCard from "./FrameCard";
import SeverityBadge from "./SeverityBadge";

// Sampling scales with the clip instead of a flat frame count: a 10s clip
// and a 2-minute clip shouldn't get the same number of looks. Bounds exist
// only to keep cost/wait time sane at the extremes, not to cap a "normal"
// clip's coverage.
const SECONDS_PER_FRAME = 2.5;
const MIN_FRAMES = 5;
const MAX_FRAMES = 40;
const CONCURRENCY = 4;

interface FrameResult {
  index: number;
  timestampSeconds: number;
  thumbnail: string;
  vlm: Frame["vlm"] | null;
  error?: string;
}

type Status = "idle" | "extracting" | "analyzing" | "done" | "error";

function toDashboardFrames(results: FrameResult[], baseTime: Date): Frame[] {
  return results
    .filter((f) => f.vlm)
    .map((f) => ({
      frame_id: `upload-${f.index}`,
      patrol_id: "UPLOAD",
      timestamp: new Date(baseTime.getTime() + f.timestampSeconds * 1000).toISOString(),
      zone: "uploaded_video",
      source: "user_upload" as const,
      image_file: null,
      thumbnail_data_url: f.thumbnail,
      vlm: f.vlm!,
    }));
}

export default function VideoAnalyzer() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [frames, setFrames] = useState<FrameResult[]>([]);
  // placeholder until handleFile sets a real timestamp in its event handler -
  // computing `new Date()` here would run during Next's static prerender
  const [uploadedAt, setUploadedAt] = useState<Date>(() => new Date(0));
  const [summary, setSummary] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saved" | "saved-no-thumbnails" | "failed">("idle");
  const [existingUpload] = useState<UserUpload | null>(() => getUserUpload());

  function frameCountFor(durationSeconds: number): number {
    return Math.min(MAX_FRAMES, Math.max(MIN_FRAMES, Math.round(durationSeconds / SECONDS_PER_FRAME)));
  }

  async function extractFrames(file: File): Promise<{ timestampSeconds: number; dataUrl: string }[]> {
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const url = URL.createObjectURL(file);
    video.src = url;

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("Could not read this video file."));
    });

    const duration = video.duration;
    if (!isFinite(duration) || duration <= 0) {
      throw new Error("Could not determine video duration.");
    }
    const frameCount = frameCountFor(duration);
    const step = duration / frameCount;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 360;
    const ctx = canvas.getContext("2d")!;

    const results: { timestampSeconds: number; dataUrl: string }[] = [];
    for (let i = 0; i < frameCount; i++) {
      const t = Math.min(i * step + step / 2, duration - 0.05);
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener("seeked", onSeeked);
          resolve();
        };
        video.addEventListener("seeked", onSeeked);
        video.currentTime = t;
      });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      results.push({ timestampSeconds: t, dataUrl: canvas.toDataURL("image/jpeg", 0.8) });
    }
    URL.revokeObjectURL(url);
    return results;
  }

  async function analyzeFrame(dataUrl: string, timestampSeconds: number): Promise<Frame["vlm"]> {
    const base64 = dataUrl.split(",")[1];
    const res = await fetch("/api/analyze-frame", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: base64, timestampSeconds }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "analysis failed");
    return data.vlm as Frame["vlm"];
  }

  async function handleFile(file: File) {
    setStatus("extracting");
    setErrorMsg(null);
    setFrames([]);
    setSummary(null);
    setFileName(file.name);
    setSaveState("idle");
    const startedAt = new Date();
    setUploadedAt(startedAt);
    try {
      const extracted = await extractFrames(file);
      const initial: FrameResult[] = extracted.map((e, i) => ({
        index: i,
        timestampSeconds: e.timestampSeconds,
        thumbnail: e.dataUrl,
        vlm: null,
      }));
      setFrames(initial);
      setStatus("analyzing");
      setProgress({ done: 0, total: initial.length });

      const queue = [...initial];
      let doneCount = 0;
      async function worker() {
        while (queue.length) {
          const item = queue.shift();
          if (!item) return;
          try {
            const vlm = await analyzeFrame(item.thumbnail, item.timestampSeconds);
            setFrames((prev) => prev.map((f) => (f.index === item.index ? { ...f, vlm } : f)));
          } catch (e: any) {
            setFrames((prev) => prev.map((f) => (f.index === item.index ? { ...f, error: e?.message } : f)));
          } finally {
            doneCount++;
            setProgress({ done: doneCount, total: initial.length });
          }
        }
      }
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));

      setFrames((current) => {
        const captions = current.filter((f) => f.vlm).map((f) => f.vlm!.caption);
        if (captions.length) {
          fetch("/api/analyze-summary", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ captions }),
          })
            .then((r) => r.json())
            .then((d) => setSummary(d.summary ?? null))
            .catch(() => {});
        }

        const dashboardFrames = toDashboardFrames(current, startedAt);
        const events = buildEvents(dashboardFrames, { zoneIsInformative: false, continuityGapMinutes: 0.5, idPrefix: "U" });
        const alerts = buildAllAlerts({ frames: dashboardFrames, events, idPrefix: "U" });
        const result = saveUserUpload({
          id: `upload-${startedAt.getTime()}`,
          sourceName: file.name,
          uploadedAt: startedAt.toISOString(),
          frames: dashboardFrames,
          events,
          alerts,
        });
        setSaveState(!result.ok ? "failed" : result.thumbnailsDropped ? "saved-no-thumbnails" : "saved");
        return current;
      });

      setStatus("done");
    } catch (e: any) {
      setErrorMsg(e?.message ?? "Something went wrong analyzing this video.");
      setStatus("error");
    }
  }

  const dashboardFrames: Frame[] = status === "done" ? toDashboardFrames(frames, uploadedAt) : [];
  const entities = status === "done" ? buildEvents(dashboardFrames, { zoneIsInformative: false, continuityGapMinutes: 0.5, idPrefix: "U" }) : [];
  const liveAlerts = status === "done" ? buildAllAlerts({ frames: dashboardFrames, events: entities, idPrefix: "U" }) : [];

  return (
    <div className="flex flex-col gap-5">
      <video ref={videoRef} className="hidden" muted playsInline preload="auto" />
      <canvas ref={canvasRef} className="hidden" />

      {existingUpload && status === "idle" && (
        <div className="flex items-center justify-between rounded-lg border border-series-orange/30 bg-series-orange/10 p-4 text-sm text-text-secondary">
          <span>
            A previous upload (<strong className="text-text-primary">{existingUpload.sourceName}</strong>) is currently
            merged into your Overview/Frame Log/Events/Alerts. Analyzing a new video replaces it.
          </span>
          <button
            onClick={() => {
              clearUserUpload();
              window.location.reload();
            }}
            className="shrink-0 rounded-md border border-border px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-raised"
          >
            Clear it
          </button>
        </div>
      )}

      <div className="rounded-lg border border-dashed border-border bg-surface p-6 text-center">
        <input
          type="file"
          accept="video/*"
          id="video-upload"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
        <label
          htmlFor="video-upload"
          className="cursor-pointer rounded-md bg-series-blue px-4 py-2 text-sm font-medium text-white"
        >
          Choose a video file
        </label>
        <p className="mt-2 text-xs text-text-muted">
          {fileName ? `Selected: ${fileName}` : "MP4/WebM, any length"}
        </p>
        <p className="mt-1 text-xs text-text-muted">
          Frames are sampled roughly every {SECONDS_PER_FRAME}s of footage (at least {MIN_FRAMES}, capped at{" "}
          {MAX_FRAMES} for very long clips to keep wait time and API usage reasonable) &mdash; not a fixed count,
          right in your browser. Only the sampled still frames are sent to the server, one at a time.
        </p>
      </div>

      {status === "extracting" && <div className="text-sm text-text-secondary">Extracting frames from the video...</div>}
      {status === "analyzing" && (
        <div className="text-sm text-text-secondary">
          Analyzing frame {progress.done} of {progress.total}...
        </div>
      )}
      {status === "error" && (
        <div className="rounded-lg border border-status-critical/40 bg-status-critical/10 p-4 text-sm text-status-critical">
          {errorMsg}
        </div>
      )}

      {status === "done" && (
        <div
          className={`rounded-lg border p-4 text-sm ${
            saveState === "failed"
              ? "border-status-critical/40 bg-status-critical/10 text-status-critical"
              : "border-status-good/40 bg-status-good/10 text-text-secondary"
          }`}
        >
          {saveState === "failed" ? (
            "Could not save this result locally (storage quota exceeded) - results below are still viewable on this page, but won't appear elsewhere."
          ) : (
            <>
              Merged into your dashboard for this browser session &mdash; check{" "}
              <Link href="/" className="text-series-blue hover:underline">Overview</Link>,{" "}
              <Link href="/logs" className="text-series-blue hover:underline">Frame Log</Link>,{" "}
              <Link href="/events" className="text-series-blue hover:underline">Events</Link>,{" "}
              <Link href="/alerts" className="text-series-blue hover:underline">Alerts</Link>, or{" "}
              <Link href="/ask" className="text-series-blue hover:underline">Ask the Agent</Link>.
              {saveState === "saved-no-thumbnails" && " (Thumbnails were too large to store alongside the analysis, so frame images won't show elsewhere, but captions, entities, and alerts did save.)"}
            </>
          )}
        </div>
      )}

      {frames.length > 0 && (
        <div className="flex flex-col gap-4">
          {summary && (
            <div className="rounded-lg border border-border bg-surface p-4">
              <h2 className="text-sm font-semibold text-text-primary">Video summary</h2>
              <p className="mt-1 text-sm italic text-text-secondary">&ldquo;{summary}&rdquo;</p>
            </div>
          )}

          {status === "done" && (
            <div className="rounded-lg border border-border bg-surface p-4">
              <h2 className="text-sm font-semibold text-text-primary">Detected entities ({entities.length})</h2>
              {entities.length === 0 && <p className="mt-1 text-xs text-text-muted">No people or vehicles detected.</p>}
              <ul className="mt-2 flex flex-col gap-1.5">
                {entities.map((e) => (
                  <li key={e.event_id} className="flex items-center justify-between rounded-md bg-surface-raised px-3 py-1.5 text-xs">
                    <span className="text-text-primary">
                      {e.category === "vehicle" ? "\u{1F697}" : "\u{1F9CD}"} {e.description}
                    </span>
                    <span className="text-text-muted">{e.total_occurrences} occurrence(s)</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {status === "done" && liveAlerts.length > 0 && (
            <div className="rounded-lg border border-border bg-surface p-4">
              <h2 className="text-sm font-semibold text-text-primary">Alerts</h2>
              <ul className="mt-2 flex flex-col gap-2">
                {liveAlerts.map((a) => (
                  <li key={a.alert_id} className="flex items-center gap-2 text-xs">
                    <SeverityBadge severity={a.severity} />
                    <span className="text-text-primary">{a.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {frames.map((f) =>
              f.vlm ? (
                <FrameCard
                  key={f.index}
                  frame={{
                    frame_id: `upload-${f.index}`,
                    patrol_id: "UPLOAD",
                    timestamp: new Date(uploadedAt.getTime() + f.timestampSeconds * 1000).toISOString(),
                    zone: "uploaded_video",
                    source: "user_upload",
                    image_file: null,
                    thumbnail_data_url: f.thumbnail,
                    vlm: f.vlm,
                  }}
                />
              ) : (
                <div key={f.index} className="flex gap-3 rounded-lg border border-border bg-surface p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.thumbnail} alt="" className="h-20 w-32 shrink-0 rounded-md object-cover" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="tabular text-xs text-text-muted">{f.timestampSeconds.toFixed(1)}s</div>
                    {f.error ? (
                      <p className="text-xs text-status-critical">Error: {f.error}</p>
                    ) : (
                      <p className="text-xs text-text-muted">analyzing...</p>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
