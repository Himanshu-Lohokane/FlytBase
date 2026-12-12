import Image from "next/image";
import type { Frame } from "@/lib/types";
import { formatTime, zoneLabel } from "@/lib/format";

const LIGHTING_DOT: Record<string, string> = {
  day: "bg-status-good",
  dusk: "bg-status-warning",
  night: "bg-series-violet",
};

export default function FrameCard({ frame }: { frame: Frame }) {
  const objectTags = Array.from(
    new Set(
      frame.vlm.objects.map((o) =>
        [o.color, o.make_model_guess ?? o.subtype].filter(Boolean).join(" ")
      )
    )
  );
  return (
    <div className="flex gap-3 rounded-lg border border-border bg-surface p-3">
      <div className="relative h-20 w-32 shrink-0 overflow-hidden rounded-md bg-surface-raised">
        {frame.thumbnail_data_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={frame.thumbnail_data_url} alt={frame.vlm.caption} className="h-full w-full object-cover" />
        ) : frame.image_file ? (
          <Image src={`/frames/${frame.image_file}`} alt={frame.vlm.caption} fill className="object-cover" sizes="128px" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[10px] text-text-muted">
            simulated frame
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
          <span className="tabular font-medium text-text-primary">{formatTime(frame.timestamp)}</span>
          <span>&middot;</span>
          <span>{zoneLabel(frame.zone)}</span>
          <span className={`inline-block h-1.5 w-1.5 rounded-full ${LIGHTING_DOT[frame.vlm.lighting]}`} title={frame.vlm.lighting} />
          <span>{frame.vlm.lighting}</span>
          {frame.source === "real_video" && (
            <span className="rounded bg-series-blue/15 px-1.5 py-0.5 text-[10px] font-medium text-series-blue">
              real video
            </span>
          )}
          {frame.source === "user_upload" && (
            <span className="rounded bg-series-orange/15 px-1.5 py-0.5 text-[10px] font-medium text-series-orange">
              your upload
            </span>
          )}
        </div>
        <p className="text-sm text-text-primary">{frame.vlm.caption}</p>
        {objectTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {objectTags.map((t) => (
              <span key={t} className="rounded-full border border-border px-2 py-0.5 text-[11px] text-text-secondary">
                {t}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
