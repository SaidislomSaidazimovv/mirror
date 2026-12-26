"""Writes the exam: speakers no network trained on, each phrase in seven
conditions, with kinds of noise that were not in training either.
python exam.py <work folder> <phrases per corpus>"""
import json
import os
import sys
import wave

import numpy as np

from augment import RATE, Noise, echo, microphone, read, rms, speech_level

work, many = sys.argv[1], int(sys.argv[2])
r = np.random.default_rng(7)
os.makedirs(f"{work}/exam", exist_ok=True)
rows = [json.loads(q) for q in open(f"{work}/units.jsonl")]
rows = [q for q in rows if os.path.exists(f"{work}/wav/{q['id']}.wav")]
speakers = {q["sp"] for q in rows if q["sp"].startswith("SSB") and not q.get("test")}
native = [q for q in rows if q["sp"][0] == "D"]
other = [q for q in rows if q.get("test") and q["sp"] not in speakers and 3 <= len(q["units"]) <= 12]
noise = Noise([f"{work}/noise/demand/*benchmark_test*.wav"], [])
talk = [f"{work}/wav/{q['id']}.wav" for q in other]
text = {}
for q in native:
    text.setdefault(q["id"].split("_")[1], []).append(q)


def save(name, x):
    with wave.open(f"{work}/exam/{name}.wav", "wb") as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).round().astype(np.int16).tobytes())


def hush(x):
    return np.concatenate([np.zeros(int(0.3 * RATE)), x, np.zeros(int(0.3 * RATE))]).astype(np.float32)


def add(x, n, snr):
    return x + n * (speech_level(x) / rms(n) * 10 ** (-snr / 20))


def babble(n):
    return sum(v / rms(v) for v in (noise.take(r, read(talk[r.integers(len(talk))]), n) for _ in range(6)))


def conditions(x):
    x = hush(x) / np.abs(x).max() * 0.6
    place = lambda: noise.take(r, noise.clips[r.integers(len(noise.clips))], len(x))
    yield "clean", x
    yield "noise 20", add(x, place(), 20)
    yield "noise 10", add(x, place(), 10)
    yield "noise 5", add(x, place(), 5)
    yield "noise 0", add(x, place(), 0)
    yield "voices 10", add(x, babble(len(x)), 10)
    yield "far", echo(r, add(x, place(), 15)) * 0.01
    yield "shout", np.clip(microphone(r, x) * 6, -1, 1)


out = []
for corpus, pool in (("thchs", native), ("aishell", other)):
    done = 0
    while done < many:
        q = pool[r.integers(len(pool))]
        x = read(f"{work}/wav/{q['id']}.wav")
        size, a, model = len(q["units"]), 0, None
        if corpus == "thchs":
            same = [m for m in text[q["id"].split("_")[1]] if m["sp"] != q["sp"] and m["units"] == q["units"]]
            if not same:
                continue
            m = same[r.integers(len(same))]
            size = int(r.integers(3, 10))
            a = int(r.integers(0, len(q["units"]) - size))
            cut = lambda row, wav: wav[int(row["spans"][a][0] * RATE):int(row["spans"][a + size - 1][2] * RATE)]
            save(f"m{len(out)}", hush(cut(m, read(f"{work}/wav/{m['id']}.wav"))))
            model = [[s[0] - m["spans"][a][0] + 0.3, s[2] - m["spans"][a][0] + 0.3] for s in m["spans"][a:a + size]]
            x = cut(q, x)
        for name, y in conditions(x):
            save(f"{len(out)}-{name.replace(' ', '')}", y)
        out.append({"corpus": corpus, "sp": q["sp"], "units": q["units"][a:a + size], "tones": q["tones"][a:a + size], "model": model,
                    "spans": [[s[0] - q["spans"][a][0] + 0.3, s[2] - q["spans"][a][0] + 0.3] for s in q["spans"][a:a + size]] if "spans" in q else None})
        done += 1
json.dump(out, open(f"{work}/exam.json", "w"))
print(len(out), "phrases", len({o["sp"] for o in out}), "speakers", sum(len(o["tones"]) for o in out), "syllables")
