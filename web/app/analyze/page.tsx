import VideoAnalyzer from "@/components/VideoAnalyzer";

export default function AnalyzePage() {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">Analyze Your Video</h1>
        <p className="mt-1 text-sm text-text-muted">
          This is the live path, separate from the demo dashboard: upload any video and it&rsquo;s analyzed fresh,
          right now, by the same Gemini-based perception step the offline pipeline uses &mdash; frames are sampled
          in your browser (no server-side video processing), each sent to Gemini vision individually, then grouped
          into entities and checked against simple loitering/recurrence heuristics, client-side.
        </p>
      </div>
      <VideoAnalyzer />
    </div>
  );
}
