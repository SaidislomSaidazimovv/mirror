"""Finds a known sentence in a recording: python line_up.py <work> <sounds.pkl> <in.jsonl> <out.jsonl> <part> <parts>
The same search as web/src/lib/lineUp.ts."""
import json
import pickle
import sys

import numpy as np

HOLD = (2, 4)  # frames a consonant and a vowel last at least


def chain(units):
    """States as (unit, syllable or -1, where one may come from)."""
    states = [(0, -1, [0])]
    doors = [-1, 0]  # -1: the recording may start here
    for s, u in enumerate(units):
        for k, unit in enumerate(u):
            hold = HOLD[1] if k == len(u) - 1 else HOLD[0]
            for h in range(hold):
                i = len(states)
                came = list(doors) if h == 0 else [i - 1]
                if h == hold - 1:
                    came.append(i)
                states.append((unit, s, came))
                doors = [i]
        i = len(states)
        states.append((0, -1, [i - 1, i]))
        doors = [i - 1, i]
    return states, doors


def line_up(lp, units):
    """lp: (frames, units) log chances. Returns (start, vowel, end) frames per syllable and the mean score."""
    states, doors = chain(units)
    n, m = len(lp), len(states)
    best = np.full(m, -np.inf)
    for j, (u, _, came) in enumerate(states):
        if j == 0 or -1 in came:
            best[j] = lp[0, u]
    come = np.full((m, 3), m)
    for j, (_, _, came) in enumerate(states):
        c = [i for i in came if i >= 0]
        come[j, :len(c)] = c
    unit = np.array([u for u, _, _ in states])
    back = np.zeros((n, m), np.int32)
    rows = np.arange(m)
    for t in range(1, n):
        v = np.append(best, -np.inf)[come]
        k = v.argmax(1)
        back[t] = come[rows, k]
        best = v[rows, k] + lp[t, unit]
    j = max(doors, key=lambda j: best[j])
    score = best[j]
    if not np.isfinite(score):
        return None, -np.inf
    spans = np.zeros((len(units), 3))
    spans[:, :2] = n
    for t in range(n - 1, -1, -1):
        s = states[j][1]
        if s >= 0:
            vowel = t if states[j][0] == units[s][-1] else n
            spans[s] = min(spans[s, 0], t), min(spans[s, 1], vowel), max(spans[s, 2], t + 1)
        j = back[t, j]
    return spans, score / n


def forward(p, x):
    """nets.sounds in numpy for one recording."""
    def near(x, d):
        z = np.pad(x, ((d, d), (0, 0)))
        return np.concatenate([z[:-2 * d], x, z[2 * d:]], 1)

    go = lambda q, v: v @ q["w"] + q["b"]
    b = p["body"]
    h = np.maximum(0, go(b["in"], near(x, 1)))
    for d, q in zip((1, 2, 4, 8, 1), b["blocks"]):
        mean = h.mean(0)
        g = go(q["sum"], np.concatenate([mean, np.sqrt(((h - mean) ** 2).mean(0) + 1e-5)]))
        h = h + go(q["out"], np.maximum(0, go(q["conv"], near(h, d)) + g))
    return h


def sounds(p, mel):
    y = forward(p, mel) @ p["out"]["w"] + p["out"]["b"]
    y -= y.max(1, keepdims=True)
    return y - np.log(np.exp(y).sum(1, keepdims=True))


if __name__ == "__main__":
    from augment import read
    from front import hear

    work, model, source, out, part, parts = *sys.argv[1:5], int(sys.argv[5]), int(sys.argv[6])
    p = pickle.load(open(model, "rb"))
    import os
    with open(f"{out}.{part}", "w") as f:
        for row in [json.loads(q) for q in open(source)][part::parts]:
            path = f"{work}/wav/{row['id']}.wav"
            if not os.path.exists(path) or len(row["units"]) > 40:
                continue
            spans, score = line_up(sounds(p, hear(read(path))[:, :40]), row["units"])
            if spans is None:
                continue
            row["spans"] = [[a / 100, m / 100, b / 100] for a, m, b in spans.tolist()]
            row["score"] = float(score)
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
