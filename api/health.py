"""GET /api/health — is the API up, and is voice cloning open to learners.

Cloning is opened by hand, with VOICE_CLONING=on, once the ElevenLabs plan
allows it: a key alone does not say so. Nothing else about keys or providers
is told.
"""
import json
import os
from http.server import BaseHTTPRequestHandler


class handler(BaseHTTPRequestHandler):  # noqa: N801 — Vercel requires this name
    def do_GET(self) -> None:  # noqa: N802
        cloning = os.environ.get("VOICE_CLONING", "").strip().lower() == "on"
        body = json.dumps({"ok": True, "cloning": cloning}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args) -> None:
        return
