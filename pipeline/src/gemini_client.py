"""
Thin REST wrapper around the Gemini API (generativelanguage.googleapis.com).

We talk to the raw REST endpoint instead of an SDK: SDK surface for this API has
changed release to release, and the REST contract (generateContent / embedContent)
is the stable part. Retries with backoff because the public free-tier models
occasionally return 503 "model overloaded" - see pipeline/NOTES.md.
"""
import base64
import os
import time
import json
import requests
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env"))

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"

# Candidate models, tried in order. The free tier occasionally returns 503
# "overloaded" on the big default alias; a same-generation lighter model is a
# reasonable fallback rather than failing the whole pipeline run.
MODEL_CANDIDATES = [m.strip() for m in os.environ.get(
    "GEMINI_MODEL_CANDIDATES", "gemini-2.5-flash,gemini-flash-latest,gemini-flash-lite-latest"
).split(",")]
EMBED_MODEL = os.environ.get("GEMINI_EMBED_MODEL", "gemini-embedding-001")

RETRIES_PER_MODEL = 3
BACKOFF_BASE_SECONDS = 2


class GeminiError(RuntimeError):
    pass


def _post_with_retry(url_for_model, payload: dict) -> dict:
    """url_for_model(model_name) -> url. Tries each candidate model, with a
    short retry/backoff budget per model, before giving up."""
    last_err = None
    for model in MODEL_CANDIDATES:
        url = url_for_model(model)
        for attempt in range(RETRIES_PER_MODEL):
            resp = requests.post(url, json=payload, timeout=60)
            if resp.status_code == 200:
                return resp.json()
            last_err = f"{model} -> {resp.status_code}: {resp.text[:300]}"
            if resp.status_code in (429, 500, 503):
                time.sleep(BACKOFF_BASE_SECONDS * (2 ** attempt))
                continue
            break  # non-retryable error, try next model
    raise GeminiError(f"Gemini API error, all models/retries exhausted: {last_err}")


def _extract_text(response: dict) -> str:
    try:
        parts = response["candidates"][0]["content"]["parts"]
        return "".join(p.get("text", "") for p in parts).strip()
    except (KeyError, IndexError, TypeError):
        raise GeminiError(f"Unexpected Gemini response shape: {json.dumps(response)[:500]}")


def generate_text(prompt: str, system_instruction: str = None, temperature: float = 0.2) -> str:
    """Plain text-in, text-out call."""
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": temperature},
    }
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}
    url_for = lambda model: f"{BASE_URL}/{model}:generateContent?key={GEMINI_API_KEY}"
    data = _post_with_retry(url_for, payload)
    return _extract_text(data)


def analyze_image(image_path: str, prompt: str, system_instruction: str = None) -> str:
    """Vision call: image bytes + prompt -> text (we ask for JSON text and parse it ourselves)."""
    with open(image_path, "rb") as f:
        img_b64 = base64.b64encode(f.read()).decode("utf-8")
    payload = {
        "contents": [{
            "role": "user",
            "parts": [
                {"text": prompt},
                {"inline_data": {"mime_type": "image/jpeg", "data": img_b64}},
            ],
        }],
        "generationConfig": {"temperature": 0.1},
    }
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}
    url_for = lambda model: f"{BASE_URL}/{model}:generateContent?key={GEMINI_API_KEY}"
    data = _post_with_retry(url_for, payload)
    return _extract_text(data)


def embed_text(text: str) -> list:
    payload = {"content": {"parts": [{"text": text}]}}
    url_for = lambda model: f"{BASE_URL}/{EMBED_MODEL}:embedContent?key={GEMINI_API_KEY}"
    data = _post_with_retry(url_for, payload)
    return data["embedding"]["values"]


def parse_json_loose(text: str) -> dict:
    """Gemini sometimes wraps JSON in ```json fences; strip those before parsing."""
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("```")[1]
        if cleaned.startswith("json"):
            cleaned = cleaned[4:]
    return json.loads(cleaned.strip())
