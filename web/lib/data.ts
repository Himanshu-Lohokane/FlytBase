import fs from "fs";
import path from "path";
import type { DataBundle } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");

let cachedBundle: DataBundle | null = null;

export function getBundle(): DataBundle {
  if (cachedBundle) return cachedBundle;
  const raw = fs.readFileSync(path.join(DATA_DIR, "bundle.json"), "utf-8");
  cachedBundle = JSON.parse(raw) as DataBundle;
  return cachedBundle;
}

let cachedEmbeddings: Record<string, number[]> | null = null;

export function getEmbeddings(): Record<string, number[]> {
  if (cachedEmbeddings) return cachedEmbeddings;
  const raw = fs.readFileSync(path.join(DATA_DIR, "embeddings.json"), "utf-8");
  cachedEmbeddings = JSON.parse(raw);
  return cachedEmbeddings as Record<string, number[]>;
}
