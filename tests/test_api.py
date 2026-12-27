"""API tests against a fake upstream. Run: python3 -m unittest discover tests"""
import http.client
import importlib.util
import json
import os
import pathlib
import re
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

API = pathlib.Path(__file__).resolve().parent.parent / "api"
NAMES = ["asr", "clone", "clone_delete", "explain", "synth", "translate"]
ALICE = "Xb7hH8MSUJpSbSDYk0k2"
VOICE = "NewVoice0000000000AA"
SITE = "https://mirror.example"

upstream = []
upstream_status = 200
openai_status = 200
chat_reply = {}
slowable = True  # whether the voice takes a speed


class Upstream(BaseHTTPRequestHandler):
    def _any(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        upstream.append((self.command, self.path, body))
        status = upstream_status
        if self.path.startswith("/openai") and openai_status != 200:
            status = openai_status
        out = json.dumps({"choices": [{"message": {"content": json.dumps(chat_reply)}}], "voice_id": VOICE, "text": "你好", "secret": "BILLING"}).encode()
        if b'"speed"' in body and not slowable:
            status = 422
        self.send_response(status)
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    do_GET = do_POST = do_DELETE = _any

    def log_message(self, *_):
        pass


def serve(handler):
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server.server_port


modules, ports = {}, {}


def setUpModule():
    base = f"http://127.0.0.1:{serve(Upstream)}"
    os.environ.update(
        ELEVENLABS_API_KEY="k", ELEVENLABS_BASE=base, HF_TOKEN="k", HF_ASR_ENDPOINT=base,
        OPENAI_API_KEY="k", GEMINI_API_KEY="", ALLOWED_ORIGINS="https://partner.example",
        VERCEL="1", NO_PROXY="*", VOICE_CLONING="on",
        # A stale override must not make another voice public.
        DEMO_VOICE_ID="PersonalClone0000000",
    )
    for name in NAMES:
        spec = importlib.util.spec_from_file_location(f"api_{name}", API / f"{name}.py")
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        if hasattr(mod, "OPENAI_ASR_ENDPOINT"):
            mod.OPENAI_ASR_ENDPOINT = base + "/openai-asr"
        if hasattr(mod, "OPENAI_ENDPOINT"):
            mod.OPENAI_ENDPOINT = base + "/openai"
        modules[name], ports[name] = mod, serve(mod.handler)


def call(name, body, origin=SITE, headers=None):
    raw = body if isinstance(body, bytes) else json.dumps(body).encode()
    h = {"Content-Type": "application/json", "Host": "mirror.example"}
    if origin:
        h["Origin"] = origin
    h.update(headers or {})
    conn = http.client.HTTPConnection("127.0.0.1", ports[name], timeout=10)
    conn.request("POST", f"/api/{name}", raw, h)
    res = conn.getresponse()
    return res.status, json.loads(res.read()), res


def audio(size=5000, label="mirror-uzbek", consent=b"yes"):
    return (
        b'--B\r\nContent-Disposition: form-data; name="audio"; filename="a.webm"\r\n'
        b"Content-Type: audio/webm\r\n\r\n" + b"x" * size +
        b'\r\n--B\r\nContent-Disposition: form-data; name="label"\r\n\r\n' + label.encode() +
        b'\r\n--B\r\nContent-Disposition: form-data; name="consent"\r\n\r\n' + consent +
        b"\r\n--B--\r\n"
    ), {"Content-Type": "multipart/form-data; boundary=B"}


class ApiTest(unittest.TestCase):
    def setUp(self):
        global upstream_status, openai_status
        upstream_status = openai_status = 200
        chat_reply.clear()
        upstream.clear()
        for m in modules.values():
            m._rate_hits.clear()

    def test_shared_blocks_identical(self):
        for pattern, names in (
            (r"# --- shared guard.*?# --- end shared guard ---", NAMES),
            (r"# --- shared voice token.*?# --- end shared voice token ---",
             ["clone", "clone_delete", "synth"]),
        ):
            blocks = {re.search(pattern, (API / f"{n}.py").read_text(), re.S).group() for n in names}
            self.assertEqual(len(blocks), 1)

    def test_origin(self):
        for name in NAMES:
            for origin in ("https://evil.example", None):
                self.assertEqual(call(name, {}, origin=origin)[0], 403, name)
        body = {"voiceId": ALICE, "text": "你好"}
        self.assertEqual(call("synth", body, origin="http://localhost:5173")[0], 403)
        self.assertEqual(call("synth", body)[0], 200)
        status, _, res = call("synth", body, origin="https://partner.example")
        self.assertEqual(status, 200)
        self.assertEqual(res.getheader("Access-Control-Allow-Origin"), "https://partner.example")

    def test_voice_lifecycle_needs_token(self):
        raw, h = audio()
        _, clone, _ = call("clone", raw, headers=h)
        self.assertEqual(clone["voiceId"], VOICE)
        token = clone["voiceToken"]
        upstream.clear()
        for bad in (None, "", "0" * 64, "é", "\ud800", 5):
            self.assertEqual(call("synth", {"voiceId": VOICE, "text": "a", "voiceToken": bad})[0], 403)
            self.assertEqual(call("clone_delete", {"voiceId": VOICE, "voiceToken": bad})[0], 403)
        other = {"voiceId": "OtherVoice0000000000", "voiceToken": token, "text": "a"}
        self.assertEqual(call("synth", other)[0], 403)
        self.assertEqual(call("clone_delete", other)[0], 403)
        self.assertEqual(upstream, [])
        self.assertEqual(call("synth", {"voiceId": VOICE, "text": "a", "voiceToken": token})[0], 200)
        self.assertEqual(call("clone_delete", {"voiceId": VOICE, "voiceToken": token})[1], {"ok": True})
        self.assertEqual([u[:2] for u in upstream], [
            ("POST", f"/v1/text-to-speech/{VOICE}"), ("DELETE", f"/v1/voices/{VOICE}")])

    def test_path_traversal_and_stale_demo_override(self):
        for vid in ("../history/ITEM", "X?a=b", "../../v1/convai/agents/A", "a" * 65):
            self.assertEqual(call("clone_delete", {"voiceId": vid})[0], 400, vid)
            self.assertEqual(call("synth", {"voiceId": vid, "text": "a"})[0], 400, vid)
        self.assertEqual(call("synth", {"voiceId": "PersonalClone0000000", "text": "a"})[0], 403)
        self.assertEqual(upstream, [])

    def test_size_limits(self):
        self.assertEqual(call("synth", {"voiceId": ALICE, "text": "a" * 601})[0], 400)
        self.assertEqual(call("synth", {"voiceId": ALICE, "text": "a" * 9000})[0], 413)
        ok = {"l1": "uzbek", "language": "uz", "phoneme": "y"}
        self.assertEqual(call("explain", {**ok, "target": "a" * 301})[0], 400)
        for size in (0, 5):
            raw, h = audio(size)
            self.assertEqual(call("clone", raw, headers=h)[0], 400)
            self.assertEqual(call("asr", raw, headers=h)[0], 400)
        self.assertEqual(upstream, [])

    def test_malformed_input_is_400(self):
        ok = {"l1": "uzbek", "language": "uz"}
        cases = [
            ("explain", {**ok, "transcript": 1}), ("explain", {**ok, "language": ["uz"]}),
            ("explain", {**ok, "l1": "klingon"}), ("translate", {"text": 5, "sourceL1": "russian"}),
            ("translate", {"text": "a", "sourceL1": {}}),
        ] + [(n, b"\xff\xfe") for n in ("clone_delete", "explain", "synth", "translate")] + [
            (n, []) for n in ("clone_delete", "explain", "synth", "translate")]
        for name, body in cases:
            self.assertEqual(call(name, body)[0], 400, (name, body))
        for length in ("abc", "-5"):
            self.assertEqual(call("synth", b"", headers={"Content-Length": length})[0], 400)

    def test_rate_limit_per_ip(self):
        body = {"voiceId": ALICE, "text": "a"}
        codes = [call("synth", body, headers={"X-Forwarded-For": "1.1.1.1"})[0] for _ in range(13)]
        self.assertEqual(codes, [200] * 12 + [429])
        self.assertEqual(call("synth", body, headers={"X-Forwarded-For": "2.2.2.2"})[0], 200)

    def test_synth_speaks_slowly_where_it_can(self):
        global slowable
        body = {"voiceId": ALICE, "text": "你好"}
        try:
            self.assertEqual(call("synth", body)[1]["source"], "elevenlabs")
            self.assertEqual(len(upstream), 1)
            self.assertIn(b'"speed": 0.85', upstream[-1][2])
            slowable = False
            self.assertEqual(call("synth", body)[1]["source"], "elevenlabs")
            self.assertNotIn(b"speed", upstream[-1][2])
        finally:
            slowable = True

    def test_provider_errors_stay_private(self):
        global upstream_status
        upstream_status = 402
        raw, h = audio()
        for name, body, hdr in (("asr", raw, h), ("clone", raw, h),
                                ("translate", {"text": "a", "sourceL1": "english"}, None)):
            _, payload, _ = call(name, body, headers=hdr)
            self.assertNotIn("BILLING", json.dumps(payload))
            self.assertEqual(payload["source"], "fallback")

    def test_asr_ok(self):
        raw, h = audio()
        out = call("asr", raw, headers=h)[1]
        self.assertEqual((out["transcript"], out["source"]), ("你好", "openai"))
        self.assertEqual(len(upstream), 1)

    def test_asr_falls_back_to_whisper(self):
        global openai_status
        raw, h = audio()
        for openai_status in (400, 429):
            out = call("asr", raw, headers=h)[1]
            self.assertEqual((out["transcript"], out["source"]), ("你好", "huggingface"))

    def test_cloning_is_off_until_opened(self):
        raw, h = audio()
        modules["clone"].CLONING = False
        try:
            self.assertEqual(call("clone", raw, headers=h)[1]["reason"], "cloning_off")
        finally:
            modules["clone"].CLONING = True
        self.assertEqual(upstream, [])  # the recording went nowhere

        spec = importlib.util.spec_from_file_location("api_health", API / "health.py")
        health = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(health)
        port = serve(health.handler)
        try:
            for value, cloning in (("on", True), ("", False), ("no", False)):
                os.environ["VOICE_CLONING"] = value
                conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
                conn.request("GET", "/api/health")
                self.assertEqual(json.loads(conn.getresponse().read()), {"ok": True, "cloning": cloning})
        finally:
            os.environ["VOICE_CLONING"] = "on"

    def test_clone_needs_consent(self):
        raw, h = audio(consent=b"")
        self.assertEqual(call("clone", raw, headers=h)[0], 400)
        self.assertEqual(upstream, [])

    def test_translate_returns_only_chinese(self):
        body = {"text": "salom", "sourceL1": "uzbek"}
        for hanzi, source in (("你好", "openai"), ("hello", "fallback"), (None, "fallback"),
                              ("好" * 61, "fallback")):
            chat_reply["hanzi"] = hanzi
            self.assertEqual(call("translate", body)[1]["source"], source)

    def test_explain(self):
        body = {"l1": "uzbek", "language": "uz", "phoneme": "tone 2", "expected": "xué", "heard": "xuě"}
        chat_reply.update(explanation="a", tip="b")
        self.assertEqual(call("explain", body)[1]["source"], "openai")
        self.assertIn("xué", json.loads(upstream[0][2])["messages"][1]["content"])
        chat_reply.clear()
        self.assertEqual(call("explain", body)[1]["source"], "fallback")


if __name__ == "__main__":
    unittest.main()
