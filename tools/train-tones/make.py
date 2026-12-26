"""Writes training examples: python make.py <work folder> <name> <part> <count> <source ...>
A source is a .jsonl with id, units, spans, tones; sounds are in <work>/wav."""
import glob
import json
import sys

import numpy as np

from augment import RATE, Noise, read, spoil, voice
from front import hear

FRAMES, MOST = 320, 9


def held_out(row):
    """Speakers no network ever trains on."""
    return row["sp"][0] == "D" or row.get("test", False) or row.get("use", "train") != "train"


def pack(f):
    """One byte per value."""
    out = np.empty(f.shape, np.uint8)
    out[:, :41] = np.clip(f[:, :41] * 40 + 128, 0, 255)
    out[:, 41:] = np.clip(f[:, 41:] * 250 + 64, 0, 255)
    return out


def phrase(r, row, x):
    """A few neighbouring syllables with silence around them."""
    n = len(row["units"])
    size = min(n, int(r.integers(1, MOST + 1)))
    a = int(r.integers(0, n - size + 1))
    spans = np.array(row["spans"][a:a + size])
    start = max(0, spans[0, 0] - (r.uniform(0, 0.03) if a else 0.1))
    end = min(len(x) / RATE, spans[-1, 2] + (r.uniform(0, 0.03) if a + size < n else 0.1))
    lead, tail = r.uniform(0.02, 0.6, 2)
    x = np.concatenate([np.zeros(int(lead * RATE)), x[int(start * RATE):int(end * RATE)], np.zeros(int(tail * RATE))])
    return x.astype(np.float32), spans - start + lead, slice(a, a + size)


def label(spans, units, n):
    """The unit heard in each frame."""
    y = np.zeros(n, np.uint8)
    for (a, m, b), u in zip(spans, units):
        a, m, b = (int(round(v)) for v in (a, m, b))
        if len(u) == 2:
            y[a:m] = u[0]
            y[m:b] = u[1]
        else:
            y[a:b] = u[0]
    return y


def example(r, noise, row, x, clean=False):
    x, spans, part = phrase(r, row, x)
    if not clean and r.random() < 0.6:
        x, k = voice(r, x)
        spans = spans * k
    f = hear(x if clean else spoil(r, noise, x))
    spans = spans * 100
    if not clean and r.random() < 0.6:  # said slower
        slow = r.uniform(0.85, 1.8)
        at = np.arange(int(len(f) * slow)) / slow
        k = np.minimum(at.astype(int), len(f) - 1)
        w = (at - k)[:, None]
        f = f[k] * (1 - w) + f[np.minimum(k + 1, len(f) - 1)] * w
        spans = spans * slow
    return f, spans, row["units"][part], row["tones"][part], row.get("right", [1] * len(row["tones"]))[part]


if __name__ == "__main__":
    work, name, part, count = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
    r = np.random.default_rng(1000 + part)
    rows = [json.loads(line) for s in sys.argv[5:] for line in open(s)]
    rows = [q for q in rows if "spans" in q and not held_out(q)]
    noise = Noise(
        [f"{work}/noise/musan/*[0-8].wav", f"{work}/noise/demand/*feature_scorer_train*.wav"],
        [f"{work}/wav/{q['id']}.wav" for q in rows],
    )
    X = np.lib.format.open_memmap(f"{work}/{name}_x{part}.npy", "w+", np.uint8, (count, FRAMES, 113))
    Y = np.zeros((count, FRAMES), np.uint8)
    N = np.zeros(count, np.int32)
    P = np.zeros((count, MOST, 2), np.float32)
    T = np.full((count, MOST), -1, np.int8)
    R = np.ones((count, MOST), np.float32)
    i = 0
    while i < count:
        row = rows[r.integers(len(rows))]
        x = read(f"{work}/wav/{row['id']}.wav")
        for _ in range(3):
            f, spans, units, tones, right = example(r, noise, row, x)
            if len(f) > FRAMES or i >= count:
                continue
            X[i] = 0
            X[i, :len(f)] = pack(f)
            N[i] = len(f)
            Y[i, :len(f)] = label(spans, units, len(f))
            P[i, :len(spans)] = spans[:, [0, 2]]
            T[i, :len(tones)] = tones
            R[i, :len(tones)] = right
            i += 1
    X.flush()
    np.savez(f"{work}/{name}_y{part}.npz", y=Y, n=N, p=P, t=T, r=R)
    print(name, part, count, f"{len(rows)} sentences to choose from")
