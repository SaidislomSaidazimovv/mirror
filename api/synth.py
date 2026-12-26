"""POST /api/synth — ElevenLabs text-to-speech proxy.

Generates the "golden voice" — the user's cloned voice saying the
Mandarin demo sentence correctly. Uses Flash v2.5 for sub-75ms
generation per the dev handover.

Returns the audio as a base64 string so the frontend can drop it into
an <audio src="data:..."> without a second round-trip.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import sys
import time
from http.server import BaseHTTPRequestHandler
from typing import Any
from urllib.parse import urlsplit

import requests


EL_KEY = os.environ.get("ELEVENLABS_API_KEY", "").strip()
EL_BASE = os.environ.get("ELEVENLABS_BASE", "https://api.elevenlabs.io")
EL_MODEL = os.environ.get("ELEVENLABS_MODEL", "eleven_flash_v2_5")


# The stock voice behind "Skip with demo voice" (web/src/data/demoUser.ts).
# It is the only voice anyone may use without a token, so it is hardcoded:
# an env override left pointing at a personal clone would make that public.
DEMO_VOICE_ID = "Xb7hH8MSUJpSbSDYk0k2"
# A 200-character custom sentence comes to roughly 500 characters of pinyin.
MAX_TEXT_CHARS = 600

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


# --- shared voice token: keep byte-identical in clone, clone_delete and synth ---
# /api/clone signs every voice it creates; synth and clone_delete only act on
# a voice whose token matches, so knowing a voice id is not enough to use it.
_VOICE_ID_RE = re.compile(r"[A-Za-z0-9]{8,64}")


def _voice_token(voice_id: str) -> str:
    secret = os.environ.get("VOICE_TOKEN_SECRET", "").strip() or EL_KEY
    return hmac.new(
        secret.encode(), f"mirror-voice:{voice_id}".encode(), hashlib.sha256
    ).hexdigest()


def _owns_voice(voice_id: str, token: Any) -> bool:
    return (
        bool(EL_KEY)
        and isinstance(token, str)
        and token.isascii()
        and hmac.compare_digest(token.encode(), _voice_token(voice_id).encode())
    )
# --- end shared voice token ---


def _char_times(alignment: Any) -> list[list[Any]] | None:
    """[[character, start, end], ...] in seconds, or None when the reply does
    not have the documented shape. The browser needs these to score tones."""
    try:
        rows = [
            [str(c), round(float(a), 3), round(float(b), 3)]
            for c, a, b in zip(
                alignment["characters"],
                alignment["character_start_times_seconds"],
                alignment["character_end_times_seconds"],
                strict=True,
            )
        ]
    except (KeyError, TypeError, ValueError):
        return None
    return rows or None


def _call_elevenlabs(voice_id: str, text: str) -> dict[str, Any]:
    if not EL_KEY or voice_id == "demo-fallback":
        return {"audioBase64": "", "source": "prerendered", "reason": "no_key_or_fallback"}

    def request(path: str, **extra: Any) -> requests.Response:
        return requests.post(
            f"{EL_BASE}/v1/text-to-speech/{voice_id}{path}",
            headers={"xi-api-key": EL_KEY, "Content-Type": "application/json"},
            json={
                "text": text,
                "model_id": EL_MODEL,
                # Per Mirror DevHandover v02 §14.2:
                # "stability 0.55, similarity 0.85, style 0.0 (let the
                # model render clean Mandarin tones, don't push style)."
                "voice_settings": {
                    "stability": 0.55,
                    "similarity_boost": 0.85,
                    "style": 0.0,
                    "use_speaker_boost": True,
                    **extra,
                },
            },
            # Flash v2.5 is fast on warm paths, but the first synth of a fresh
            # clone can take 20-25s. The browser gives up at 35s.
            timeout=30,
        )

    # Full speed is five syllables a second, too quick to follow or measure.
    timed = lambda: request("/with-timestamps", speed=0.85)  # noqa: E731
    try:
        res = timed()
        if res.status_code == 429:  # too many voices at once on this plan
            time.sleep(1.5)
            res = timed()
        if res.status_code == 200:
            data = res.json()
            audio = data.get("audio_base64")
            if isinstance(audio, str) and audio:
                return {
                    "audioBase64": audio,
                    "source": "elevenlabs",
                    "chars": _char_times(data.get("alignment")),
                }
        # Sound without timing is still worth having; a bad key or an empty
        # quota would only fail twice.
        if res.status_code not in (401, 402, 429):
            res = request("")
        if res.status_code != 200:
            print(f"synth: elevenlabs {res.status_code} {res.text[:200]}", file=sys.stderr)
            return {
                "audioBase64": "",
                "source": "prerendered",
                "reason": f"elevenlabs_{res.status_code}",
            }
        return {
            "audioBase64": base64.b64encode(res.content).decode("ascii"),
            "source": "elevenlabs",
            "chars": None,
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "audioBase64": "",
            "source": "prerendered",
            "reason": f"exception:{exc.__class__.__name__}",
        }


class handler(BaseHTTPRequestHandler):  # noqa: N801
    def _cors(self) -> None:
        _send_cors(self)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self) -> None:  # noqa: N802
        raw = _guarded_body(self, max_bytes=8_000, per_minute=12)
        if raw is None:
            return
        try:
            body = json.loads(raw.decode("utf-8")) if raw else {}
        except ValueError:
            self._respond(400, {"error": "invalid JSON body"})
            return
        if not isinstance(body, dict):
            self._respond(400, {"error": "body must be a JSON object"})
            return

        voice_id = body.get("voiceId")
        text = body.get("text")
        if not isinstance(voice_id, str) or not voice_id:
            self._respond(400, {"error": "voiceId is required"})
            return
        if not isinstance(text, str) or not text:
            self._respond(400, {"error": "text is required"})
            return
        if len(text) > MAX_TEXT_CHARS:
            self._respond(400, {"error": "text too long"})
            return
        if voice_id not in ("demo-fallback", DEMO_VOICE_ID):
            if not _VOICE_ID_RE.fullmatch(voice_id):
                self._respond(400, {"error": "invalid voiceId"})
                return
            if not _owns_voice(voice_id, body.get("voiceToken")):
                self._respond(403, {"error": "voice_not_owned"})
                return

        self._respond(200, _call_elevenlabs(voice_id, text))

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
