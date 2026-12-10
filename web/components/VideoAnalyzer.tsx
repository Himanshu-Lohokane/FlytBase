"use client";

import { useRef, useState } from "react";
import type { VlmOutput } from "@/lib/perception";
import { buildEntities, buildLiveAlerts, type Entity, type LiveAlert } from "@/lib/aggregate";

const MAX_FRAMES = 14;
const MIN_FRAME_GAP_SECONDS = 1;
const CONCURRENCY = 3;

interface FrameResult {
  index: number;
  timestampSeconds: number;
  thumbnail: string;
  vlm: VlmOutput | null;
  error?: string;
}

type Status = "idle" | "extracting" | "analyzing" | "done" | "error";

export default function VideoAnalyzer() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [frames, setFrames] = useState<FrameResult[]>([]);
  const [summary, setSummary] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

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
    const frameCount = Math.min(MAX_FRAMES, Math.max(1, Math.floor(duration / MIN_FRAME_GAP_SECONDS)));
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

  async function analyzeFrame(dataUrl: string, timestampSeconds: number): Promise<VlmOutput> {
    const base64 = dataUrl.split(",")[1];
    const res = await fetch("/api/analyze-frame", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: base64, timestampSeconds }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "analysis failed");
    return data.vlm as VlmOutput;
  }

  async function handleFile(file: File) {
    setStatus("extracting");
    setErrorMsg(null);
    setFrames([]);
    setSummary(null);
    setFileName(file.name);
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
        return current;
      });

      setStatus("done");
    } catch (e: any) {
      setErrorMsg(e?.message ?? "Something went wrong analyzing this video.");
      setStatus("error");
    }
  }

  const analyzedFrames = frames.filter((f) => f.vlm) as (FrameResult & { vlm: VlmOutput })[];
  const entities: Entity[] =
    status === "done"
      ? buildEntities(analyzedFrames.map((f) => ({ index: f.index, timestampSeconds: f.timestampSeconds, vlm: f.vlm })))
      : [];
  const liveAlerts: LiveAlert[] = status === "done" ? buildLiveAlerts(entities, analyzedFrames.map((f) => ({ index: f.index, timestampSeconds: f.timestampSeconds, vlm: f.vlm }))) : [];

  return (
    <div className="flex flex-col gap-5">
      <video ref={videoRef} className="hidden" muted playsInline preload="auto" />
      <canvas ref={canvasRef} className="hidden" />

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
          {fileName ? `Selected: ${fileName}` : "MP4/WebM, ideally under a minute or two for a quick demo"}
        </p>
        <p className="mt-1 text-xs text-text-muted">
          Up to {MAX_FRAMES} frames are sampled evenly across the clip, right in your browser - nothing is uploaded
          to a server except the sampled still frames, one at a time.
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
              <h2 className="text-sm font-semibold text-text-primary">
                Detected entities ({entities.length})
              </h2>
              {entities.length === 0 && <p className="mt-1 text-xs text-text-muted">No people or vehicles detected.</p>}
              <ul className="mt-2 flex flex-col gap-1.5">
                {entities.map((e, i) => (
                  <li key={i} className="flex items-center justify-between rounded-md bg-surface-raised px-3 py-1.5 text-xs">
                    <span className="text-text-primary">
                      {e.category === "vehicle" ? "🚗" : "🧍"} {e.description}
                    </span>
                    <span className="text-text-muted">{e.occurrences.length} occurrence(s)</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {status === "done" && liveAlerts.length > 0 && (
            <div className="rounded-lg border border-border bg-surface p-4">
              <h2 className="text-sm font-semibold text-text-primary">Alerts</h2>
              <ul className="mt-2 flex flex-col gap-1.5">
                {liveAlerts.map((a, i) => (
                  <li
                    key={i}
                    className={`rounded-md px-3 py-1.5 text-xs ${
                      a.severity === "critical"
                        ? "bg-status-critical/15 text-status-critical"
                        : a.severity === "warning"
                        ? "bg-status-warning/15 text-status-warning"
                        : "bg-series-blue/15 text-series-blue"
                    }`}
                  >
                    {a.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {frames.map((f) => (
              <div key={f.index} className="flex gap-3 rounded-lg border border-border bg-surface p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.thumbnail} alt="" className="h-20 w-32 shrink-0 rounded-md object-cover" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="tabular text-xs text-text-muted">{f.timestampSeconds.toFixed(1)}s</div>
                  {f.vlm ? (
                    <>
                      <p className="text-sm text-text-primary">{f.vlm.caption}</p>
                      <p className="text-xs text-text-muted">
                        {f.vlm.lighting} &middot; {f.vlm.people_count} people &middot; {f.vlm.vehicle_count} vehicles
                      </p>
                    </>
                  ) : f.error ? (
                    <p className="text-xs text-status-critical">Error: {f.error}</p>
                  ) : (
                    <p className="text-xs text-text-muted">analyzing...</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
