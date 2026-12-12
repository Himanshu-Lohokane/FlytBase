"use client";

import { useState } from "react";
import { getUserUpload } from "@/lib/localStore";

type Msg = { role: "user" | "agent"; text: string };

const SUGGESTIONS = [
  "What objects were in the video?",
  "Show all truck events",
  "Was there any alert at night?",
  "Summarize everything that happened today",
  "What did you find in the video I uploaded?",
];

export default function ChatClient() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  async function ask(question: string) {
    if (!question.trim() || loading) return;
    setMessages((m) => [...m, { role: "user", text: question }]);
    setInput("");
    setLoading(true);
    try {
      // /api/chat runs server-side and has no access to this browser's
      // localStorage, so any uploaded video's data has to be sent up
      // explicitly - otherwise the agent can only ever see the demo day.
      const upload = getUserUpload();
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          // strip the base64 thumbnails - the agent needs captions/objects,
          // not image bytes, and this keeps the request small
          localUpload: upload
            ? {
                sourceName: upload.sourceName,
                frames: upload.frames.map(({ thumbnail_data_url, ...f }) => f),
                events: upload.events,
                alerts: upload.alerts,
              }
            : null,
        }),
      });
      const data = await res.json();
      setMessages((m) => [
        ...m,
        { role: "agent", text: res.ok ? data.answer : `Error: ${data.error ?? "something went wrong"}` },
      ]);
    } catch {
      setMessages((m) => [...m, { role: "agent", text: "Error: could not reach the agent." }]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            onClick={() => ask(s)}
            className="rounded-full border border-border px-3 py-1.5 text-xs text-text-secondary hover:bg-surface-raised"
          >
            {s}
          </button>
        ))}
      </div>

      <div className="flex min-h-[320px] flex-col gap-3 rounded-lg border border-border bg-surface p-4">
        {messages.length === 0 && (
          <div className="text-sm text-text-muted">
            Ask anything about today&rsquo;s patrol &mdash; the agent answers using the full frame log, entity
            events, and alerts from today, plus anything you&rsquo;ve analyzed on this browser via Analyze
            Your Video, not just the last question.
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] whitespace-pre-line rounded-lg px-3 py-2 text-sm ${
                m.role === "user" ? "bg-series-blue/20 text-text-primary" : "bg-surface-raised text-text-primary"
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}
        {loading && <div className="text-xs text-text-muted">thinking&hellip;</div>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
        className="flex gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a follow-up question..."
          className="flex-1 rounded-md border border-border bg-surface px-3 py-2 text-sm text-text-primary"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-md bg-series-blue px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </div>
  );
}
