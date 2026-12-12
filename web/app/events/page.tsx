import { getBundle } from "@/lib/data";
import EventsClient from "@/components/EventsClient";

export default function EventsPage() {
  const bundle = getBundle();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">Entity Events</h1>
        <p className="mt-1 text-sm text-text-muted">
          Frame-level sightings aggregated into entities &mdash; recurring vehicles/people are grouped with every
          occurrence (enter/exit time + zone), e.g. &ldquo;blue Ford F150 entered twice today&rdquo;. Built from the
          demo day&rsquo;s frames (mix of real video + authored scenarios &mdash; see Overview) plus anything you&rsquo;ve
          analyzed on this browser via Analyze Your Video.
        </p>
      </div>
      <EventsClient events={bundle.events} />
    </div>
  );
}
