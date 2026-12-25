"""POST /api/clone_delete — release an ElevenLabs voice slot.

The Starter plan caps the workspace at 10 IVC voice slots. Mirror clones
a fresh voice on every Reference Capture, so without this endpoint the
11th visitor would hit a "slot full" error from ElevenLabs and the
"hear your own voice" promise would silently break.

We expose this as POST (rather than DELETE) because the frontend calls
it from navigator.sendBeacon() on tab close — sendBeacon only does POST,
and the call has to survive the page unload. The voice ID arrives as a
JSON body; the ElevenLabs API key never leaves the server.

Body: {"voiceId": "...", "voiceToken": "..."} — both from /api/clone
Returns: {"ok": true} on success, {"ok": false, "reason": "..."} on
anything else. We never throw — a failed cleanup is best-effort, not a
demo blocker.
"""
from __future__ import annotations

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

# Never delete the preset demo voice ID — it's the hardcoded Skip-path
# voice in web/src/data/demoUser.ts and must survive across sessions.
PROTECTED_VOICE_IDS = {
    "demo-fallback",
    os.environ.get("DEMO_VOICE_ID", "").strip(),
}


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


def _call_elevenlabs_delete(voice_id: str) -> dict[str, Any]:
    if not EL_KEY:
        return {"ok": False, "reason": "no_elevenlabs_key"}
    try:
        res = requests.delete(
            f"{EL_BASE}/v1/voices/{voice_id}",
            headers={"xi-api-key": EL_KEY, "accept": "application/json"},
            timeout=10,
        )
        if res.status_code in (200, 204):
            return {"ok": True}
        print(f"clone_delete: elevenlabs {res.status_code} {res.text[:200]}", file=sys.stderr)
        return {"ok": False, "reason": f"elevenlabs_{res.status_code}"}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "reason": f"exception:{exc.__class__.__name__}"}


class handler(BaseHTTPRequestHandler):  # noqa: N801
    def _cors(self) -> None:
        _send_cors(self)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self) -> None:  # noqa: N802
        raw = _guarded_body(self, max_bytes=2_000, per_minute=20)
        if raw is None:
            return
        try:
            payload = json.loads(raw.decode("utf-8")) if raw else {}
        except ValueError:
            self._respond(400, {"ok": False, "reason": "invalid_json"})
            return

        voice_id = payload.get("voiceId") if isinstance(payload, dict) else None
        if not isinstance(voice_id, str) or not voice_id.strip():
            self._respond(400, {"ok": False, "reason": "missing_voice_id"})
            return

        if voice_id in PROTECTED_VOICE_IDS:
            self._respond(200, {"ok": True, "reason": "protected_skipped"})
            return

        if not _VOICE_ID_RE.fullmatch(voice_id):
            self._respond(400, {"ok": False, "reason": "invalid_voice_id"})
            return
        if not _owns_voice(voice_id, payload.get("voiceToken")):
            self._respond(403, {"ok": False, "reason": "voice_not_owned"})
            return

        self._respond(200, _call_elevenlabs_delete(voice_id))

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
