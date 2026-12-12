import Link from "next/link";
import { getBundle } from "@/lib/data";
import OverviewClient from "@/components/OverviewClient";

export default function OverviewPage() {
  const bundle = getBundle();
  const { frames, events, alerts, property } = bundle;

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">{property.name}</h1>
        <p className="mt-1 text-sm text-text-muted">
          Docked-drone patrol log &middot; {property.date} (incl. overnight patrols into the next morning)
        </p>
      </div>

      <div className="rounded-lg border border-series-blue/30 bg-series-blue/10 p-4 text-sm text-text-secondary">
        <strong className="text-text-primary">About this demo day:</strong> 9 of the 32 frames below (zone =
        Garage) are extracted from a real video clip and genuinely analyzed by Gemini vision &mdash; look for the
        &ldquo;real video&rdquo; tag on the Frame Log. The rest are authored scenarios (a text description standing
        in for a camera frame, per the assignment brief) built to exercise the alert rules realistically &mdash;
        there&rsquo;s no licensed footage of an actual nighttime intruder to test against. Both kinds flow through
        the identical perception &rarr; aggregation &rarr; alerting pipeline. Want to see it run on a video that
        isn&rsquo;t pre-baked?{" "}
        <Link href="/analyze" className="text-series-blue hover:underline">
          Try Analyze Your Video &rarr;
        </Link>
      </div>

      <OverviewClient frames={frames} events={events} alerts={alerts} />

      <section className="rounded-lg border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold text-text-primary">Daily narrative</h2>
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-text-secondary">{bundle.daily_narrative}</p>
        <p className="mt-2 text-xs text-text-muted">
          Generated from the demo day&rsquo;s log specifically; it doesn&rsquo;t yet fold in anything you&rsquo;ve
          analyzed via Analyze Your Video (see Next Steps in REPORT.md).
        </p>
      </section>

      <section className="rounded-lg border border-border bg-surface p-5">
        <h2 className="text-sm font-semibold text-text-primary">Video summary (brownie point)</h2>
        <p className="mt-1 text-xs text-text-muted">
          One-sentence AI summary of the real video clip used to validate the vision pipeline (patrol P4, garage zone).
        </p>
        <p className="mt-2 text-sm italic text-text-secondary">&ldquo;{bundle.video_summary}&rdquo;</p>
      </section>
    </div>
  );
}
