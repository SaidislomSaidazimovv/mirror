"""POST /api/explain — a short explanation of one mispronounced sound.

The browser has already worked out what differed (see
web/src/lib/pronunciation.ts); the model only words it in the learner's
language. OpenAI runs first, Gemini second. When both fail the response has
source "fallback" and the browser shows its offline cue instead.

    { transcript, target, pinyin, l1, phoneme, language, expected?, heard? }
 -> { "explanation": "...", "tip": "...", "source": "openai" | "gemini" | "fallback" }
"""
from __future__ import annotations

import json
import os
import time
from http.server import BaseHTTPRequestHandler
from typing import Any
from urllib.parse import urlsplit

import requests


OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o-mini").strip()
OPENAI_ENDPOINT = "https://api.openai.com/v1/chat/completions"

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "").strip()
if not GEMINI_MODEL or GEMINI_MODEL.startswith("gemini-2.0"):  # 2.0 was shut down
    GEMINI_MODEL = "gemini-3.6-flash"
GEMINI_ENDPOINT = (
    f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent"
)

LANGUAGE_LABELS = {
    "uz": "Uzbek (O'zbek tili — Latin script)",
    "ru": "Russian (Русский язык)",
    "en": "English",
}

L1_LABELS = {
    "russian": "Russian (native Russian speaker)",
    "uzbek": "Uzbek (native Uzbek speaker)",
}


MAX_FIELD_CHARS = {"transcript": 300, "target": 300, "pinyin": 1000, "phoneme": 16, "expected": 12, "heard": 12}

# --- shared guard: keep byte-identical in every api/*.py (tests/test_api.py checks) ---
# Duplicated on purpose: Vercel functions here stay self-contained (see asr.py).
ALLOWED_ORIGINS = [
    o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",")
    if o.strip() not in ("", "*")  # "*" would switch this check off
]
_RATE_WINDOW_SEC = 60
_rate_hits: dict[str, list[float]] = {}


def _origin_allowed(h: BaseHTTPRequestHandler) -> bool:
    """Same-origin always passes; other origins only via ALLOWED_ORIGINS.
    Browsers send Origin on every POST, so a missing one is not our UI."""
    origin = h.headers.get("Origin") or ""
    if not origin:
        return False
    if origin in ALLOWED_ORIGINS:
        return True
    parsed = urlsplit(origin)
    host = h.headers.get("X-Forwarded-Host") or h.headers.get("Host") or ""
    if parsed.netloc == host:
        return True
    # Vite dev server proxying to a local backend.
    return not os.environ.get("VERCEL") and parsed.hostname in ("localhost", "127.0.0.1")


def _rate_limited(h: BaseHTTPRequestHandler, per_minute: int) -> bool:
    """Best effort: memory is per warm instance, so this slows a single
    abuser down but is not a quota. Pair it with provider spend limits."""
    ip = (h.headers.get("X-Forwarded-For") or h.client_address[0]).split(",")[0].strip()
    now = time.monotonic()
    if len(_rate_hits) > 5000:
        _rate_hits.clear()
    hits = [t for t in _rate_hits.get(ip, []) if now - t < _RATE_WINDOW_SEC]
    limited = len(hits) >= per_minute
    if not limited:
        hits.append(now)
    _rate_hits[ip] = hits
    return limited


def _guarded_body(h: Any, max_bytes: int, per_minute: int) -> bytes | None:
    """Run the origin, rate and size checks, then read the body. Returns
    None when the request was refused; the response is already sent."""
    if not _origin_allowed(h):
        h._respond(403, {"error": "origin_not_allowed"})
        return None
    if _rate_limited(h, per_minute):
        h._respond(429, {"error": "rate_limited"})
        return None
    try:
        length = int(h.headers.get("Content-Length") or "0")
    except ValueError:
        length = -1
    if length < 0:
        h._respond(400, {"error": "bad_content_length"})
        return None
    if length > max_bytes:
        h.close_connection = True
        h._respond(413, {"error": "body_too_large"})
        return None
    return h.rfile.read(length)


def _send_cors(h: BaseHTTPRequestHandler) -> None:
    if _origin_allowed(h):
        h.send_header("Access-Control-Allow-Origin", h.headers["Origin"])
        h.send_header("Vary", "Origin")
    h.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
    h.send_header("Access-Control-Allow-Headers", "Content-Type")
    h.send_header("Access-Control-Max-Age", "600")
# --- end shared guard ---


def _build_prompt(payload: dict[str, Any]) -> str:
    def field(name: str) -> str:
        return (payload.get(name) or "").strip()

    expected, heard = field("expected"), field("heard")
    difference = (
        f"Syllable to fix: {expected}. The recogniser heard {heard} instead.\n"
        if expected and heard
        else ""
    )
    return (
        f"Target sentence: {field('target')} ({field('pinyin')})\n"
        f"Recogniser transcript: {field('transcript')}\n"
        f"{difference}"
        f"Sound that differs: {field('phoneme')}\n"
        f"Learner's first language: {L1_LABELS[payload['l1']]}\n\n"
        f"Write in {LANGUAGE_LABELS[payload['language']]}, in plain words a "
        "learner without linguistics training understands:\n"
        "- explanation: at most 2 short sentences. Name the syllable in pinyin, "
        "say what differs, then what tongue, lips or pitch must do.\n"
        "- tip: one physical exercise to try right now, one sentence.\n"
        "Talk only about the sound listed above. If it is a tone, talk about "
        "pitch, not the tongue. Do not quote words or sounds from the learner's "
        "language unless you are certain they exist. No IPA, no citations, no praise.\n"
        'Reply as JSON: {"explanation": "...", "tip": "..."}'
    )


def _fallback(reason: str) -> dict[str, Any]:
    """The browser holds the offline cues, so there is no text to send."""
    return {"explanation": "", "tip": "", "source": "fallback", "reason": reason}


def _call_openai(payload: dict[str, Any]) -> dict[str, Any]:
    """Primary path. GPT-4o-mini returns the JSON response in 2-5s
    on warm requests, much tighter than Gemini Flash for the same
    prompt — that's why we moved off Gemini as default. The
    `response_format: json_object` flag plus our explicit JSON
    instruction give ~99% schema compliance without needing
    Gemini's responseSchema validator."""
    if not OPENAI_API_KEY:
        return _fallback("no_openai_key")

    body = {
        "model": OPENAI_MODEL,
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are a Mandarin pronunciation tutor. Respond only in "
                    "valid JSON matching the exact shape the user asks for. "
                    "Never invent academic citations or sources."
                ),
            },
            {"role": "user", "content": _build_prompt(payload)},
        ],
        "temperature": 0.3,
        "top_p": 0.92,
        # 500 tokens leaves headroom for RU/UZ outputs which are
        # 1.5× longer than English by token count.
        "max_tokens": 500,
        "response_format": {"type": "json_object"},
    }

    try:
        res = requests.post(
            OPENAI_ENDPOINT,
            headers={
                "Authorization": f"Bearer {OPENAI_API_KEY}",
                "Content-Type": "application/json",
            },
            data=json.dumps(body),
            # 15s leaves comfortable headroom over the ~3-8s real
            # response time; cold starts on rare new models touch 12s.
            timeout=15,
        )
        if res.status_code != 200:
            return _fallback(f"openai_{res.status_code}")
        data = res.json()
        choices = data.get("choices") or []
        if not choices:
            return _fallback("no_choices")
        text = (choices[0].get("message") or {}).get("content", "").strip()
        if not text:
            return _fallback("empty_text")
        parsed = json.loads(text)
        explanation = (parsed.get("explanation") or "").strip()
        tip = (parsed.get("tip") or "").strip()
        if not explanation or not tip:
            return _fallback("missing_fields")
        return {
            "explanation": explanation,
            "tip": tip,
            "source": "openai",
            "reason": None,
        }
    except requests.exceptions.Timeout:
        return _fallback("openai_timeout")
    except json.JSONDecodeError:
        return _fallback("openai_bad_json")
    except Exception as exc:  # noqa: BLE001
        return _fallback(f"openai_exception:{exc.__class__.__name__}")


def _call_gemini(payload: dict[str, Any]) -> dict[str, Any]:
    if not GEMINI_API_KEY:
        return _fallback("no_gemini_key")

    body = {
        "contents": [
            {"role": "user", "parts": [{"text": _build_prompt(payload)}]}
        ],
        "generationConfig": {
            "temperature": 0.3,
            "topP": 0.92,
            # Bumping again because at 380 the longer Russian/Uzbek
            # outputs were still occasionally truncated mid-tip. 500
            # gives enough headroom for two-sentence explanations plus
            # a one-line tip in any of our three target languages.
            "maxOutputTokens": 500,
            "responseMimeType": "application/json",
            "responseSchema": {
                "type": "object",
                "properties": {
                    "explanation": {"type": "string"},
                    "tip": {"type": "string"},
                },
                "required": ["explanation", "tip"],
            },
        },
    }

    try:
        res = requests.post(
            GEMINI_ENDPOINT,
            # In a header, not the URL: URLs end up in logs.
            headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY},
            data=json.dumps(body),
            timeout=12,
        )
        if res.status_code != 200:
            return _fallback(f"gemini_{res.status_code}")
        data = res.json()
        candidates = data.get("candidates") or []
        if not candidates:
            return _fallback("no_candidates")
        parts = candidates[0].get("content", {}).get("parts", [])
        text = ""
        for part in parts:
            text += part.get("text", "")
        text = text.strip()
        if not text:
            return _fallback("empty_text")
        parsed = json.loads(text)
        explanation = (parsed.get("explanation") or "").strip()
        tip = (parsed.get("tip") or "").strip()
        if not explanation or not tip:
            return _fallback("missing_fields")
        return {
            "explanation": explanation,
            "tip": tip,
            "source": "gemini",
            "reason": None,
        }
    except requests.exceptions.Timeout:
        return _fallback("timeout")
    except json.JSONDecodeError:
        return _fallback("bad_json")
    except Exception as exc:  # noqa: BLE001
        return _fallback(f"exception:{exc.__class__.__name__}")


class handler(BaseHTTPRequestHandler):  # noqa: N801 — Vercel requires this name
    def _cors(self) -> None:
        _send_cors(self)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self) -> None:  # noqa: N802
        raw = _guarded_body(self, max_bytes=16_000, per_minute=15)
        if raw is None:
            return
        try:
            payload = json.loads(raw.decode("utf-8") or "{}")
        except ValueError:
            self._respond(400, {"error": "invalid JSON body"})
            return
        if not isinstance(payload, dict):
            self._respond(400, {"error": "body must be a JSON object"})
            return

        # Each field goes into the prompt, so bound it here: otherwise this
        # is a free general-purpose LLM proxy.
        for field, max_chars in MAX_FIELD_CHARS.items():
            value = payload.get(field) or ""
            if not isinstance(value, str) or len(value) > max_chars:
                self._respond(400, {"error": f"invalid {field}"})
                return
        # str() because a JSON list or object is unhashable and would raise here.
        if str(payload.get("l1")) not in L1_LABELS or str(payload.get("language")) not in LANGUAGE_LABELS:
            self._respond(400, {"error": "unsupported l1 or language"})
            return

        # Primary: OpenAI GPT-4o-mini (~3-5s, USA, no training).
        # Backup: Gemini Flash if OpenAI is unreachable or unset.
        # Final fallback: the offline cues in web/src/lib/tutorFallback.ts. Each step only
        # fires when the previous one returns source == "fallback".
        result = _call_openai(payload)
        if result.get("source") == "fallback" and GEMINI_API_KEY:
            backup = _call_gemini(payload)
            if backup.get("source") == "gemini":
                result = backup
        self._respond(200, result)

    def _respond(self, status: int, body: dict[str, Any]) -> None:
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json")
        encoded = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def log_message(self, *_args) -> None:  # pragma: no cover
        return
