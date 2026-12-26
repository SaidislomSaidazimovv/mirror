"""Marks the networks on learners they never heard, against three teachers:
python teachers.py <work folder> <learners with spans .jsonl> <tones.pkl ...>"""
import json
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from augment import read
from front import hear
from judge import GOOD, OFF, together


def sit(job):
    work, q, nets = job
    spans = np.array([[round(s[0] * 100), round(s[-1] * 100)] for s in q["spans"]])
    return together(nets, hear(read(f"{work}/wav/{q['id']}.wav"))[:, 40:], spans)


if __name__ == "__main__":
    work, source, nets = sys.argv[1], sys.argv[2], [pickle.load(open(p, "rb")) for p in sys.argv[3:]]
    rows = [json.loads(q) for q in open(source)]
    for use in ("limits", "exam", "native"):  # the limits were chosen on "limits" only
        pick = [q for q in rows if q["use"] == use]
        with ProcessPoolExecutor(4) as pool:
            P = np.concatenate(list(pool.map(sit, [(work, q, nets) for q in pick], chunksize=10)))
        t, right = (np.concatenate([q[k] for q in pick]) for k in ("tones", "right"))
        p = P[np.arange(len(t)), np.maximum(t, 0)]
        for name, s in (("all say right", right == 1), ("most say wrong", right < 0.5), ("all say wrong", right == 0)):
            s = s & (t > 0)
            if s.any():
                g, o = (p[s] >= GOOD).mean(), (p[s] < OFF[t[s]]).mean()
                print(f"{use:7} {name:15}{s.sum():5} good {g:.3f} unclear {1 - g - o:.3f} off {o:.3f}")
