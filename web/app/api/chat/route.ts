import { NextRequest, NextResponse } from "next/server";
import { getBundle, getEmbeddings } from "@/lib/data";
import { generateText, embedText } from "@/lib/gemini";
import { rankFramesByEmbedding } from "@/lib/indexing";
import type { Alert, EntityEvent, Frame } from "@/lib/types";

const SYSTEM_INSTRUCTION = `You are the Drone Security Analyst Agent for a residential property, monitored by a
docked patrol drone. You answer the property owner's follow-up questions about today's patrol log, and
possibly about a separate video they uploaded and analyzed themselves via "Analyze Your Video" - if one
is included below, treat it as a second, distinct source: don't mix its entities/alerts into the demo
day's, and say which source an answer comes from when it's ambiguous.
Answer ONLY from the context provided below. Cite concrete times and zones when relevant. If the
context doesn't cover what's asked, say so plainly rather than guessing. Keep answers concise (2-5
sentences) unless the question asks for a list. Plain prose only - no markdown formatting (no
asterisks, no headers); for lists, use a simple "- " prefix per line.`;

interface LocalUpload {
  sourceName: string;
  frames: Omit<Frame, "thumbnail_data_url">[];
  events: EntityEvent[];
  alerts: Alert[];
}

function renderEvents(events: EntityEvent[]): string {
  return (
    events
      .map(
        (e) =>
          `- ${e.description} (${e.category}): seen ${e.total_occurrences}x, ` +
          e.occurrences.map((o) => `${o.enter_time.slice(11, 16)}-${o.exit_time.slice(11, 16)} @ ${o.zone}`).join("; ")
      )
      .join("\n") || "none"
  );
}

function renderAlerts(alerts: Alert[]): string {
  return alerts.map((a) => `- [${a.severity.toUpperCase()}] ${a.timestamp}: ${a.message}`).join("\n") || "none";
}

export async function POST(req: NextRequest) {
  try {
    const { question, localUpload } = (await req.json()) as { question: string; localUpload?: LocalUpload | null };
    if (!question || !question.trim()) {
      return NextResponse.json({ error: "question is required" }, { status: 400 });
    }

    const bundle = getBundle();
    const embeddings = getEmbeddings();

    const qVec = await embedText(question);
    const scored = rankFramesByEmbedding(qVec, bundle.frames, embeddings, 10);

    const frameLines = scored.map((f) => `- ${f.timestamp} [${f.zone}]: ${f.vlm.caption}`).join("\n");
    const eventLines = renderEvents(bundle.events);
    const alertLines = renderAlerts(bundle.alerts);

    let context = `Property: ${bundle.property.name}, date ${bundle.property.date}\n\nMost relevant frames:\n${frameLines}\n\nAll recurring entities today:\n${eventLines}\n\nAll alerts today:\n${alertLines}\n\nVideo summary: ${bundle.video_summary}`;

    // The demo day's frames are embedded and semantically ranked above; an
    // uploaded video is small enough (and has no precomputed embeddings) to
    // just include in full rather than rank.
    if (localUpload && localUpload.frames.length) {
      const uploadFrameLines = localUpload.frames
        .map((f) => `- ${f.timestamp.slice(11, 19)}: ${f.vlm.caption}`)
        .join("\n");
      context += `\n\n---\n\nSeparately, the user uploaded and analyzed their own video ("${localUpload.sourceName}") via Analyze Your Video. Its frames:\n${uploadFrameLines}\n\nEntities detected in that upload:\n${renderEvents(
        localUpload.events
      )}\n\nAlerts raised for that upload:\n${renderAlerts(localUpload.alerts)}`;
    }

    const prompt = `Context:\n${context}\n\nQuestion: ${question}`;
    const answer = await generateText(prompt, SYSTEM_INSTRUCTION, 0.2);

    return NextResponse.json({ answer, related_frame_ids: scored.map((f) => f.frame_id) });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err?.message ?? "internal error" }, { status: 500 });
  }
}
