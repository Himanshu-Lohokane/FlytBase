// Minimal server-side Gemini REST client - mirrors pipeline/src/gemini_client.py.
// Kept as a thin REST wrapper (not an SDK) for the same reason as the Python
// side: the REST contract is the stable surface.

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const MODEL_CANDIDATES = (process.env.GEMINI_MODEL_CANDIDATES ??
  "gemini-2.5-flash,gemini-flash-latest,gemini-flash-lite-latest").split(",");
const EMBED_MODEL = process.env.GEMINI_EMBED_MODEL ?? "gemini-embedding-001";
const RETRIES_PER_MODEL = 3;
const BACKOFF_BASE_MS = 1500;

function apiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  return key;
}

async function postWithRetry(urlForModel: (model: string) => string, payload: unknown): Promise<any> {
  let lastErr = "";
  for (const model of MODEL_CANDIDATES) {
    const url = urlForModel(model);
    for (let attempt = 0; attempt < RETRIES_PER_MODEL; attempt++) {
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (resp.ok) return resp.json();
      const text = await resp.text();
      lastErr = `${model} -> ${resp.status}: ${text.slice(0, 300)}`;
      if ([429, 500, 503].includes(resp.status)) {
        await new Promise((r) => setTimeout(r, BACKOFF_BASE_MS * 2 ** attempt));
        continue;
      }
      break;
    }
  }
  throw new Error(`Gemini API error, all models/retries exhausted: ${lastErr}`);
}

function extractText(response: any): string {
  const parts = response?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) throw new Error("Unexpected Gemini response shape");
  return parts.map((p: any) => p.text ?? "").join("").trim();
}

export async function generateText(
  prompt: string,
  systemInstruction?: string,
  temperature = 0.3
): Promise<string> {
  const payload: any = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { temperature },
  };
  if (systemInstruction) payload.systemInstruction = { parts: [{ text: systemInstruction }] };
  const data = await postWithRetry(
    (model) => `${BASE_URL}/${model}:generateContent?key=${apiKey()}`,
    payload
  );
  return extractText(data);
}

export async function analyzeImageBase64(
  base64Jpeg: string,
  prompt: string,
  systemInstruction?: string
): Promise<string> {
  const payload: any = {
    contents: [
      {
        role: "user",
        parts: [{ text: prompt }, { inline_data: { mime_type: "image/jpeg", data: base64Jpeg } }],
      },
    ],
    generationConfig: { temperature: 0.1 },
  };
  if (systemInstruction) payload.systemInstruction = { parts: [{ text: systemInstruction }] };
  const data = await postWithRetry(
    (model) => `${BASE_URL}/${model}:generateContent?key=${apiKey()}`,
    payload
  );
  return extractText(data);
}

export function parseJsonLoose(text: string): any {
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.split("```")[1];
    if (cleaned.startsWith("json")) cleaned = cleaned.slice(4);
  }
  return JSON.parse(cleaned.trim());
}

export async function embedText(text: string): Promise<number[]> {
  const data = await postWithRetry(
    () => `${BASE_URL}/${EMBED_MODEL}:embedContent?key=${apiKey()}`,
    { content: { parts: [{ text }] } }
  );
  return data.embedding.values as number[];
}

export function cosineSim(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
