import { NextRequest, NextResponse } from "next/server";
import { analyzeImageBase64, parseJsonLoose } from "@/lib/gemini";
import { PERCEPTION_SYSTEM_INSTRUCTION, perceptionPrompt } from "@/lib/perception";

// One frame per request, on purpose: each request makes exactly one Gemini
// vision call, which keeps every invocation short and safely under
// serverless time limits regardless of how many frames the client extracted.
export async function POST(req: NextRequest) {
  try {
    const { imageBase64, timestampSeconds } = (await req.json()) as {
      imageBase64: string;
      timestampSeconds: number;
    };
    if (!imageBase64) {
      return NextResponse.json({ error: "imageBase64 is required" }, { status: 400 });
    }
    const raw = await analyzeImageBase64(
      imageBase64,
      perceptionPrompt(timestampSeconds ?? 0),
      PERCEPTION_SYSTEM_INSTRUCTION
    );
    const vlm = parseJsonLoose(raw);
    return NextResponse.json({ vlm });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err?.message ?? "internal error" }, { status: 500 });
  }
}
