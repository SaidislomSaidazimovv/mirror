"""Phrases with wrong tones in a real voice: syllables swap their melodies and
the voice is rebuilt. Without these a network learns to expect the right tone
from its neighbours, and overlooks exactly the mistakes that learners make.
python resing.py <work folder> <part> <sentences> <source ...>"""
import json
import sys
import wave

import numpy as np
import pyworld

from augment import RATE, read
from make import held_out


def analyse(x):
    x = x.astype(np.float64)
    f, t = pyworld.dio(x, RATE, 65, 520)
    f = pyworld.stonemask(x, f, t, RATE)
    return f, pyworld.cheaptrick(x, f, t, RATE), pyworld.d4c(x, f, t, RATE)


def lines(f, spans, tones):
    """Voiced stretch and melody of every syllable that has enough of one."""
    out = {}
    for k, s in enumerate(spans):
        a, b = int(s[0] * 200), int(s[-1] * 200)
        v = np.nonzero(f[a:b] > 0)[0]
        if len(v) > 10 and tones[k] >= 0:
            out[k] = (a + v[0], a + v[-1] + 1, f[a + v[0]:a + v[-1] + 1])
    return out


def paste(f, line, donor):
    """The donor's melody over this syllable, stretched to its length."""
    a, b, _ = line
    v = donor > 0
    put = np.interp(np.linspace(0, len(donor) - 1, b - a), np.nonzero(v)[0], donor[v])
    f[a:b] = np.where(f[a:b] > 0, put, 0)


def smooth(f, half):
    """A voice slides from one melody into the next instead of jumping."""
    k = np.ones(2 * half + 1)
    v = (f > 0).astype(float)
    m = np.convolve(np.log(np.maximum(f, 1)) * v, k, "same") / np.maximum(np.convolve(v, k, "same"), 1)
    return np.where(f > 0, np.exp(m), 0)


def build(f, env, air):
    return pyworld.synthesize(f, env, air, RATE).astype(np.float32)


if __name__ == "__main__":
    work, part, count = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    r = np.random.default_rng(50 + part)
    rows = [json.loads(q) for s in sys.argv[4:] for q in open(s)]
    rows = [q for q in rows if not held_out(q)]
    with open(f"{work}/resung.{part}", "w") as out:
        for n in range(count):
            q = rows[r.integers(len(rows))]
            size = len(q["units"])
            a = int(r.integers(0, max(1, size - 14)))
            spans = np.array(q["spans"][a:a + 14])
            start, end = max(0, spans[0, 0] - 0.05), spans[-1, 2] + 0.05
            f, env, air = analyse(read(f"{work}/wav/{q['id']}.wav")[int(start * RATE):int(end * RATE)])
            spans = spans - start
            tones = q["tones"][a:a + 14]
            found = lines(f, spans, tones)
            if len(found) < 3:
                continue
            for v in range(3):
                g, said = f.copy(), list(tones)
                for k in found:
                    if r.random() < 0.7:
                        m = list(found)[r.integers(len(found))]
                        paste(g, found[k], found[m][2] * 2 ** r.normal(0, 1 / 12))
                        said[k] = tones[m]
                x = build(smooth(g, int(r.integers(1, 6))), env, air)
                x = x / max(1, np.abs(x).max() / 0.95)
                name = f"R{part}_{n}_{v}"
                with wave.open(f"{work}/wav/{name}.wav", "wb") as w:
                    w.setnchannels(1), w.setsampwidth(2), w.setframerate(RATE)
                    w.writeframes((x * 32767).astype(np.int16).tobytes())
                out.write(json.dumps({"id": name, "sp": "R" + q["sp"], "units": q["units"][a:a + 14], "spans": spans.tolist(), "tones": said}) + "\n")
