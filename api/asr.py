"""POST /api/asr — Mandarin speech recognition for browsers without their own.

The frontend prefers the browser's Web Speech API and only sends audio here
when that is missing or returns nothing. OpenAI transcription runs first,
HuggingFace Whisper second; either key alone is enough.

    { "transcript": "...", "source": "openai" | "huggingface" | "fallback", "reason"?: "..." }

The target sentence is never sent along: a hint would make the recogniser
"hear" the right answer.

Self-contained on purpose — Vercel only accepts files with a top-level
``class handler(BaseHTTPRequestHandler):`` declaration.
"""
from __future__ import annotations

import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler
from typing import Any
from urllib.parse import urlsplit

import requests


OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "").strip()
OPENAI_ASR_MODEL = os.environ.get("OPENAI_ASR_MODEL", "gpt-transcribe").strip()
OPENAI_ASR_ENDPOINT = "https://api.openai.com/v1/audio/transcriptions"

HF_TOKEN = os.environ.get("HF_TOKEN", "").strip()
# As of 2024-12, the legacy api-inference.huggingface.co host returns a
# permanent redirect to the new Inference Providers router. Pin the
# router URL so the call works whether or not the env override is set.
HF_ASR_ENDPOINT = os.environ.get(
    "HF_ASR_ENDPOINT",
    "https://router.huggingface.co/hf-inference/models/openai/whisper-large-v3",
)


# Opus/AAC runs well under 1 MB for our 10 s ceiling; Vercel itself caps at 4.5 MB.
MAX_AUDIO_BYTES = 4_000_000
MIN_AUDIO_BYTES = 1_000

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


def _extract(disposition: str, key: str) -> str | None:
    idx = disposition.find(key)
    if idx < 0:
        return None
    rest = disposition[idx + len(key):]
    if rest.startswith('"'):
        end = rest.find('"', 1)
        return rest[1:end] if end > 0 else None
    end = rest.find(";")
    return rest[:end] if end > 0 else rest


def _parse_multipart(body: bytes, content_type: str) -> dict[str, Any]:
    """Minimal multipart/form-data parser. Returns a dict where file parts
    are ``{"filename", "data", "content_type"}`` and text fields are strings."""
    if not content_type.startswith("multipart/form-data"):
        return {}
    marker = "boundary="
    idx = content_type.find(marker)
    if idx < 0:
        return {}
    boundary = content_type[idx + len(marker):].strip().strip('"')
    delimiter = b"--" + boundary.encode()
    parts = body.split(delimiter)
    result: dict[str, Any] = {}
    for part in parts:
        if not part or part.strip() in (b"", b"--", b"--\r\n"):
            continue
        if part.startswith(b"\r\n"):
            part = part[2:]
        if part.endswith(b"\r\n"):
            part = part[:-2]
        try:
            header_end = part.index(b"\r\n\r\n")
        except ValueError:
            continue
        raw_headers = part[:header_end].decode("utf-8", errors="ignore")
        data = part[header_end + 4:]
        headers: dict[str, str] = {}
        for line in raw_headers.split("\r\n"):
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()
        disposition = headers.get("content-disposition", "")
        name = _extract(disposition, "name=")
        filename = _extract(disposition, "filename=")
        if not name:
            continue
        if filename:
            result[name] = {
                "filename": filename,
                "data": data,
                "content_type": headers.get("content-type", "application/octet-stream"),
            }
        else:
            result[name] = data.decode("utf-8", errors="replace")
    return result


def _call_openai(audio_bytes: bytes, content_type: str) -> dict[str, Any]:
    if not OPENAI_API_KEY:
        return {"transcript": "", "source": "fallback", "reason": "no_openai_key"}
    mime = (content_type or "audio/webm").split(";")[0]
    ext = {"audio/mp4": "mp4", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/wav": "wav"}.get(mime, "webm")
    # gpt-transcribe takes a list of languages; older models take one.
    language = "languages[]" if OPENAI_ASR_MODEL == "gpt-transcribe" else "language"
    try:
        for fields in ({"model": OPENAI_ASR_MODEL, language: "zh"}, {"model": OPENAI_ASR_MODEL}):
            res = requests.post(
                OPENAI_ASR_ENDPOINT,
                headers={"Authorization": f"Bearer {OPENAI_API_KEY}"},
                files={"file": (f"audio.{ext}", audio_bytes, mime)},
                data=fields,
                timeout=20,
            )
            if res.status_code != 400:
                break
            # The hint is optional, so a rejected request is retried without it.
            print(f"asr: openai 400 {res.text[:200]}", file=sys.stderr)
        if res.status_code != 200:
            print(f"asr: openai {res.status_code} {res.text[:200]}", file=sys.stderr)
            return {"transcript": "", "source": "fallback", "reason": f"openai_{res.status_code}"}
        transcript = str(res.json().get("text") or "").strip()
        return {
            "transcript": transcript,
            "source": "openai",
            "reason": None if transcript else "empty_transcript",
        }
    except Exception as exc:  # noqa: BLE001
        return {"transcript": "", "source": "fallback", "reason": f"openai_{exc.__class__.__name__}"}


def _call_whisper(audio_bytes: bytes, content_type: str) -> dict[str, Any]:
    """Forward audio to HuggingFace Whisper Large V3. Returns the same
    shape as the public endpoint regardless of success/failure."""
    if not HF_TOKEN:
        return {"transcript": "", "source": "fallback", "reason": "no_hf_token"}

    try:
        res = requests.post(
            HF_ASR_ENDPOINT,
            headers={
                "Authorization": f"Bearer {HF_TOKEN}",
                "Content-Type": content_type or "audio/webm",
                "x-wait-for-model": "true",  # tolerate cold start
            },
            data=audio_bytes,
            timeout=30,
        )
        if res.status_code == 503:
            return {"transcript": "", "source": "fallback", "reason": "model_cold_start"}
        if res.status_code != 200:
            # Provider text can carry billing details: log it, never return it.
            print(f"asr: hf {res.status_code} {res.text[:200]}", file=sys.stderr)
            return {
                "transcript": "",
                "source": "fallback",
                "reason": f"hf_{res.status_code}",
            }
        data = res.json()
        transcript = ""
        if isinstance(data, dict):
            transcript = (data.get("text") or "").strip()
        elif isinstance(data, str):
            transcript = data.strip()
        elif isinstance(data, list) and data:
            first = data[0]
            if isinstance(first, dict):
                transcript = (first.get("text") or first.get("generated_text") or "").strip()
        return {
            "transcript": transcript,
            "source": "huggingface" if transcript else "fallback",
            "reason": None if transcript else "empty_transcript",
        }
    except requests.exceptions.Timeout:
        return {"transcript": "", "source": "fallback", "reason": "timeout"}
    except Exception as exc:  # noqa: BLE001
        return {
            "transcript": "",
            "source": "fallback",
            "reason": f"exception:{exc.__class__.__name__}",
        }


class handler(BaseHTTPRequestHandler):  # noqa: N801 — Vercel requires this name
    def _cors(self) -> None:
        _send_cors(self)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self) -> None:  # noqa: N802
        raw = _guarded_body(self, max_bytes=MAX_AUDIO_BYTES, per_minute=10)
        if raw is None:
            return
        ctype = self.headers.get("Content-Type", "")

        fields = _parse_multipart(raw, ctype)
        audio = fields.get("audio")
        if not isinstance(audio, dict):
            self._respond(400, {"error": "audio file is required"})
            return
        if len(audio["data"]) < MIN_AUDIO_BYTES:
            self._respond(400, {"error": "audio is empty"})
            return

        content_type = audio.get("content_type") or "audio/webm"
        payload = _call_openai(audio["data"], content_type)
        # An empty answer from a working engine is a result, not a failure.
        if payload["source"] == "fallback" and HF_TOKEN:
            first_reason = payload["reason"]
            payload = _call_whisper(audio["data"], content_type)
            if payload["source"] == "fallback":
                payload["reason"] = f"{first_reason}, {payload['reason']}"
        self._respond(200, payload)

    def _respond(self, status: int, body: dict[str, Any]) -> None:
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json")
        encoded = json.dumps(body).encode("utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def log_message(self, *_args) -> None:  # pragma: no cover
        return
