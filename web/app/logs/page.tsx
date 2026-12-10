import { getBundle } from "@/lib/data";
import FrameLogClient from "@/components/FrameLogClient";

export default function LogsPage() {
  const bundle = getBundle();
  const zones = Array.from(new Set(bundle.frames.map((f) => f.zone)));
  const frames = [...bundle.frames].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">Frame Log</h1>
        <p className="mt-1 text-sm text-text-muted">
          Every frame the drone processed today, queryable by time, zone, or object &mdash; the frame-by-frame index.
          Frames tagged <span className="rounded bg-series-blue/15 px-1.5 py-0.5 text-[10px] font-medium text-series-blue">real video</span> are
          genuinely extracted and analyzed; the rest are authored scenarios (see the Overview page for why).
        </p>
      </div>
      <FrameLogClient frames={frames} zones={zones} />
    </div>
  );
}
