"""POST /api/clone — ElevenLabs Instant Voice Cloning proxy.

Takes a reference recording (the user reading in their L1) and submits
it to ElevenLabs' Instant Voice Cloning endpoint. Returns a voice_id
plus a signed voiceToken; the frontend sends both to /api/synth and
/api/clone_delete.

The ElevenLabs API key never leaves the server.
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
# Off until the ElevenLabs plan allows cloning; /api/health tells the site.
CLONING = os.environ.get("VOICE_CLONING", "").strip().lower() == "on"
EL_BASE = os.environ.get("ELEVENLABS_BASE", "https://api.elevenlabs.io")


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


def _call_elevenlabs(audio: dict[str, Any], label: str) -> dict[str, Any]:
    # No recording of a voice leaves for a service that cannot copy it.
    if not CLONING:
        return {"voiceId": "demo-fallback", "source": "fallback", "reason": "cloning_off"}
    if not EL_KEY:
        return {"voiceId": "demo-fallback", "source": "fallback", "reason": "no_elevenlabs_key"}
    try:
        # Trust the multipart Content-Type — MediaRecorder produces WebM
        # on Chrome/Firefox, MP4 on Safari, WAV from the prerender script.
        # ElevenLabs IVC accepts all of these; what trips it up is the
        # filename/extension claiming a format the bytes don't match.
        # The frontend now sends filenames whose extension matches the
        # content-type, but we also defend here in case an older client
        # is in flight.
        content_type = audio.get("content_type", "audio/webm")
        filename = audio.get("filename", "reference.webm")
        if filename == "reference.wav" and "webm" in content_type:
            filename = "reference.webm"
        files = {
            "files": (filename, audio["data"], content_type),
        }
        data = {
            "name": label,
            "description": "Mirror instant clone (L1 reference)",
            # Background-noise removal is an extra ~3-5s on ElevenLabs's
            # side. We capture in a quiet demo room with the browser's
            # AGC on and noiseSuppression off — the source is clean
            # enough that turning the cleanup off cuts IVC latency
            # without a noticeable quality hit. Flip this back to "true"
            # if the live environment is loud.
            "remove_background_noise": "false",
        }
        res = requests.post(
            f"{EL_BASE}/v1/voices/add",
            headers={"xi-api-key": EL_KEY, "accept": "application/json"},
            files=files,
            data=data,
            # Frontend's wrapping timeout is 45s — we leave ~10s for
            # proxy + network overhead so the server response always
            # lands first. ElevenLabs IVC measured at 18-28s during
            # peak load + the older 25s budget was getting hit.
            timeout=35,
        )
        if res.status_code not in (200, 201):
            print(f"clone: elevenlabs {res.status_code} {res.text[:400]}", file=sys.stderr)
            return {
                "voiceId": "demo-fallback",
                "source": "fallback",
                "reason": f"elevenlabs_{res.status_code}",
            }
        payload = res.json()
        voice_id = payload.get("voice_id") or payload.get("voiceId")
        if not voice_id:
            return {"voiceId": "demo-fallback", "source": "fallback", "reason": "no_voice_id"}
        return {
            "voiceId": voice_id,
            "voiceToken": _voice_token(voice_id),
            "source": "elevenlabs",
        }
    except requests.Timeout:
        return {
            "voiceId": "demo-fallback",
            "source": "fallback",
            "reason": "elevenlabs_timeout",
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "voiceId": "demo-fallback",
            "source": "fallback",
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
        raw = _guarded_body(self, max_bytes=MAX_AUDIO_BYTES, per_minute=4)
        if raw is None:
            return
        ctype = self.headers.get("Content-Type", "")

        fields = _parse_multipart(raw, ctype)
        audio = fields.get("audio")
        label_raw = fields.get("label", "mirror-reference")
        if not isinstance(audio, dict):
            self._respond(400, {"error": "audio file is required"})
            return
        if len(audio["data"]) < MIN_AUDIO_BYTES:
            self._respond(400, {"error": "audio is empty"})
            return
        # A voice is biometric data: refuse to copy one nobody agreed to.
        if fields.get("consent") != "yes":
            self._respond(400, {"error": "consent is required"})
            return
        label = label_raw if isinstance(label_raw, str) else ""
        label = re.sub(r"[^A-Za-z0-9_-]", "", label)[:40] or "mirror-reference"

        self._respond(200, _call_elevenlabs(audio, label))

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
