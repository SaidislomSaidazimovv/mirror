"""Marks the exam: python judge.py <work folder> <sounds.pkl> <tones.pkl ...>
Syllables are found by the network itself, as in the app."""
import json
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from augment import read
from front import hear
from line_up import forward, line_up, sounds

CONDITIONS = ["clean", "noise20", "noise10", "noise5", "noise0", "voices10", "far", "shout"]


def tones(p, melody, spans):
    """nets.tones in numpy for one recording; spans in frames."""
    go = lambda q, v: v @ q["w"] + q["b"]
    h = forward(p, melody)
    c = np.concatenate([np.zeros((1, h.shape[1])), np.cumsum(h, 0)])
    edge = np.clip(spans[:, :1] + (spans[:, 1:] - spans[:, :1]) * np.arange(5) / 4, 0, len(h))
    low = np.minimum(np.floor(edge).astype(int), len(h) - 1)
    at = c[low] + (c[low + 1] - c[low]) * (edge - low)[..., None]
    cut = (at[:, 1:] - at[:, :-1]) / np.maximum(edge[:, 1:] - edge[:, :-1], 1e-3)[..., None]
    size = np.log(np.maximum(spans[:, 1:] - spans[:, :1], 1))
    s = np.maximum(0, go(p["cut"], np.concatenate([cut.reshape(len(spans), -1), size - size.mean()], 1)))
    for q in p["talk"]:
        z = np.pad(s, ((1, 1), (0, 0)))
        s = s + np.maximum(0, go(q, np.concatenate([z[:-2], s, z[2:]], 1)))
    y = go(p["out"], s)
    e = np.exp(y - y.max(1, keepdims=True))
    return e / e.sum(1, keepdims=True)


def sit(job):
    """One phrase in every condition: odds per syllable and how far its edges are off."""
    work, i, e, ear, tone = job
    out = []
    for c in CONDITIONS:
        f = hear(read(f"{work}/exam/{i}-{c}.wav"))
        spans, _ = line_up(sounds(ear, f[:, :40]), e["units"])
        if spans is None:
            out.append((np.full((len(e["units"]), 5), 0.2), np.full(len(e["units"]), 1.0)))
            continue
        miss = np.abs(spans / 100 - np.array(e["spans"])).mean(1) if e["spans"] else np.full(len(spans), np.nan)
        out.append((together(tone, f[:, 40:], spans) if tone else np.full((len(spans), 5), 0.2), miss))
    return out


def together(nets, melody, spans):
    """What the app does: the mean of the log odds of all tone networks."""
    q = np.exp(np.mean([np.log(tones(p, melody, spans) + 1e-9) for p in nets], 0))
    return q / q.sum(1, keepdims=True)


# The limits of web/src/lib/toneScore.ts, per tone.
GOOD, OFF = 0.2, np.array([0, 0.05, 0.04, 0.035, 0.065])


def table(P, y):
    n, said = np.arange(len(y)), y > 0
    p = P[n, np.maximum(y, 0)]
    wrong = [[(P[said & (y != t), t] >= GOOD).mean(), (P[said & (y != t), t] < OFF[t]).mean()] for t in (1, 2, 3, 4)]
    w = np.mean(wrong, 0)
    g, o = (p[said] >= GOOD).mean(), (p[said] < OFF[y[said]]).mean()
    return f"tone {(P[y >= 0].argmax(1) == y[y >= 0]).mean():.3f} | said right: good {g:.2f} unclear {1 - g - o:.2f} off {o:.3f} | said wrong: good {w[0]:.2f} off {w[1]:.2f}"


if __name__ == "__main__":
    work, ear = sys.argv[1], pickle.load(open(sys.argv[2], "rb"))
    tone = [pickle.load(open(p, "rb")) for p in sys.argv[3:]]
    exam = json.load(open(f"{work}/exam.json"))
    with ProcessPoolExecutor(4) as pool:
        done = list(pool.map(sit, [(work, i, e, ear, tone) for i, e in enumerate(exam)], chunksize=20))
    for corpus in ("thchs", "aishell"):
        pick = [i for i, e in enumerate(exam) if e["corpus"] == corpus]
        y = np.concatenate([exam[i]["tones"] for i in pick])
        for k, c in enumerate(CONDITIONS):
            miss = np.concatenate([done[i][k][1] for i in pick])
            line = table(np.concatenate([done[i][k][0] for i in pick]), y) if tone else ""
            print(f"{corpus:8}{c:9}{line} | edges off by {np.nanmedian(miss) * 1000:.0f} ms, over 80 ms: {np.nanmean(miss > 0.08):.3f}")
    pickle.dump((exam, done), open(f"{work}/judged.pkl", "wb"))
