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
        </p>
      </div>
      <FrameLogClient frames={frames} zones={zones} />
    </div>
  );
}
