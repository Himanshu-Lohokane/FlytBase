import { NextRequest, NextResponse } from "next/server";
import { generateText } from "@/lib/gemini";

export async function POST(req: NextRequest) {
  try {
    const { captions } = (await req.json()) as { captions: string[] };
    if (!captions?.length) {
      return NextResponse.json({ error: "captions is required" }, { status: 400 });
    }
    const prompt = `Here are frame-by-frame captions from one continuous uploaded video clip, in order:\n${captions
      .map((c, i) => `- frame ${i + 1}: ${c}`)
      .join("\n")}\n\nWrite exactly one sentence that summarizes what happens in this clip.`;
    const summary = await generateText(prompt, undefined, 0.2);
    return NextResponse.json({ summary });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err?.message ?? "internal error" }, { status: 500 });
  }
}
