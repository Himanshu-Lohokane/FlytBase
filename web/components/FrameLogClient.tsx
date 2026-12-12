"use client";

import { useMemo, useState } from "react";
import type { Frame } from "@/lib/types";
import FrameCard from "./FrameCard";
import { zoneLabel } from "@/lib/format";
import { useUserUpload } from "@/lib/useUserUpload";
import { mergeFrames } from "@/lib/mergeUpload";
import { filterByZone, filterByTime, filterByObjectKeyword } from "@/lib/indexing";

export default function FrameLogClient({ frames: serverFrames, zones: serverZones }: { frames: Frame[]; zones: string[] }) {
  const upload = useUserUpload();
  const frames = useMemo(
    () => mergeFrames(serverFrames, upload).sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
    [serverFrames, upload]
  );
  const zones = useMemo(
    () => (upload ? Array.from(new Set([...serverZones, ...upload.frames.map((f) => f.zone)])) : serverZones),
    [serverZones, upload]
  );
  const [zone, setZone] = useState("all");
  const [keyword, setKeyword] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const filtered = useMemo(() => {
    let result = frames;
    if (zone !== "all") result = filterByZone(result, zone);
    result = filterByTime(result, from || undefined, to || undefined);
    result = filterByObjectKeyword(result, keyword);
    return result;
  }, [frames, zone, keyword, from, to]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface p-4">
        <label className="flex flex-col gap-1 text-xs text-text-muted">
          Zone
          <select
            value={zone}
            onChange={(e) => setZone(e.target.value)}
            className="rounded-md border border-border bg-surface-raised px-2 py-1.5 text-sm text-text-primary"
          >
            <option value="all">All zones</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {zoneLabel(z)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-text-muted">
          From
          <input
            type="time"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-md border border-border bg-surface-raised px-2 py-1.5 text-sm text-text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-text-muted">
          To
          <input
            type="time"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-md border border-border bg-surface-raised px-2 py-1.5 text-sm text-text-primary"
          />
        </label>
        <label className="flex min-w-[200px] flex-1 flex-col gap-1 text-xs text-text-muted">
          Object / keyword (e.g. &ldquo;truck&rdquo;, &ldquo;person&rdquo;, &ldquo;blue&rdquo;)
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="search captions and objects"
            className="rounded-md border border-border bg-surface-raised px-2 py-1.5 text-sm text-text-primary"
          />
        </label>
        <button
          onClick={() => {
            setZone("all");
            setKeyword("");
            setFrom("");
            setTo("");
          }}
          className="rounded-md border border-border px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-raised"
        >
          Reset
        </button>
      </div>

      <div className="text-xs text-text-muted">
        {filtered.length} of {frames.length} frames
      </div>

      <div className="flex flex-col gap-2">
        {filtered.map((f) => (
          <FrameCard key={f.frame_id} frame={f} />
        ))}
        {filtered.length === 0 && (
          <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-text-muted">
            No frames match these filters.
          </div>
        )}
      </div>
    </div>
  );
}
