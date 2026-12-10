import ChatClient from "@/components/ChatClient";

export default function AskPage() {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-text-primary">Ask the Agent</h1>
        <p className="mt-1 text-sm text-text-muted">
          Retrieval-augmented Q&amp;A over today&rsquo;s indexed frames, events, and alerts.
        </p>
      </div>
      <ChatClient />
    </div>
  );
}
