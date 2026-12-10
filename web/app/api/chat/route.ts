import { NextRequest, NextResponse } from "next/server";
import { getBundle, getEmbeddings } from "@/lib/data";
import { generateText, embedText, cosineSim } from "@/lib/gemini";

const SYSTEM_INSTRUCTION = `You are the Drone Security Analyst Agent for a residential property, monitored by a
docked patrol drone. You answer the property owner's follow-up questions about today's patrol log.
Answer ONLY from the context provided below - it is the complete record of every frame, recurring
entity, and alert from today. Cite concrete times (HH:MM) and zones when relevant. If the context
doesn't cover what's asked, say so plainly rather than guessing. Keep answers concise (2-5 sentences)
unless the question asks for a list. Plain prose only - no markdown formatting (no asterisks, no
headers); for lists, use a simple "- " prefix per line.`;

export async function POST(req: NextRequest) {
  try {
    const { question } = (await req.json()) as { question: string };
    if (!question || !question.trim()) {
      return NextResponse.json({ error: "question is required" }, { status: 400 });
    }

    const bundle = getBundle();
    const embeddings = getEmbeddings();

    const qVec = await embedText(question);
    const scored = bundle.frames
      .map((f) => ({ f, score: embeddings[f.frame_id] ? cosineSim(qVec, embeddings[f.frame_id]) : -1 }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 10)
      .map((x) => x.f);

    const frameLines = scored
      .map((f) => `- ${f.timestamp} [${f.zone}]: ${f.vlm.caption}`)
      .join("\n");
    const eventLines = bundle.events
      .map(
        (e) =>
          `- ${e.description} (${e.category}): seen ${e.total_occurrences}x today, ` +
          e.occurrences.map((o) => `${o.enter_time.slice(11, 16)}-${o.exit_time.slice(11, 16)} @ ${o.zone}`).join("; ")
      )
      .join("\n");
    const alertLines =
      bundle.alerts.map((a) => `- [${a.severity.toUpperCase()}] ${a.timestamp}: ${a.message}`).join("\n") || "none";

    const context = `Property: ${bundle.property.name}, date ${bundle.property.date}\n\nMost relevant frames:\n${frameLines}\n\nAll recurring entities today:\n${eventLines}\n\nAll alerts today:\n${alertLines}\n\nVideo summary: ${bundle.video_summary}`;

    const prompt = `Context:\n${context}\n\nQuestion: ${question}`;
    const answer = await generateText(prompt, SYSTEM_INSTRUCTION, 0.2);

    return NextResponse.json({ answer, related_frame_ids: scored.map((f) => f.frame_id) });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err?.message ?? "internal error" }, { status: 500 });
  }
}
