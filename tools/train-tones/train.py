"""Trains web/src/data/toneModel.ts from the lines written by features.ts.

    python train.py <folder with *.jsonl> ../../web/src/data/toneModel.ts

Speakers whose id starts with D are never trained on; every number printed is
theirs. A "wrong" tone is simulated: a real syllable is scored as if another
tone had been intended.
"""
import glob
import json
import sys

import numpy as np
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

folder, out = sys.argv[1:3]
# The same rule as web/src/lib/toneScore.ts.
GOOD, OFF, OFF_UNCLEAR, CLEAR = 0.35, 0.08, 0.02, 0.5

rows = {False: [], True: []}
seen = {False: 0, True: 0}
for path in glob.glob(f"{folder}/*.jsonl"):
    for line in open(path):
        r = json.loads(line)
        test = r["sp"][0] == "D"
        for x, own, tone, ok in zip(r["f"], r["m"], r["tones"], r["ok"]):
            if not ok:  # the dictionary and the annotation disagree
                continue
            seen[test] += 1
            if x is not None:
                rows[test].append((x, own, tone))

size = len(rows[False][0][0])
blank = [np.nan] * size
X, M, y = (np.array(c) for c in zip(*[(x, m or blank, t) for x, m, t in rows[False]]))
has = ~np.isnan(M[:, 0])
X, y = np.vstack([X, M[has]]), np.r_[y, y[has]]
clf = make_pipeline(
    StandardScaler(),
    MLPClassifier((32,), alpha=1e-2, learning_rate_init=2e-3, batch_size=256, max_iter=30, early_stopping=True, random_state=0),
).fit(X, y)

Xt, Mt, yt = (np.array(c) for c in zip(*[(x, m or blank, t) for x, m, t in rows[True]]))
P = clf.predict_proba(Xt)
Q = np.full(P.shape, np.nan)
known = ~np.isnan(Mt[:, 0])
Q[known] = clf.predict_proba(Mt[known])
print(f"trained on {len(y)} syllables; {len(yt)} of {seen[True]} from unseen speakers could be measured")
print(f"tone recognised out of five: {(P.argmax(1) == yt).mean():.3f}")


def verdicts(p, q):
    limit = np.where(q > CLEAR, OFF, OFF_UNCLEAR)
    v = np.where(p >= GOOD, 0, np.where(p < limit, 2, 1))
    return [round(float((v == k).mean()), 3) for k in range(3)]


full = yt > 0
at = np.arange(len(yt))
print("said correctly -> good / unsure / off", verdicts(P[at, yt][full], Q[at, yt][full]))
rng = np.random.default_rng(0)
p, q = [], []
for said in range(1, 5):
    for meant in range(1, 5):
        if said != meant:
            here = yt == said
            p.append(P[here][:, meant])
            # The model voice did say `meant`: borrow how clear such syllables are.
            q.append(rng.choice(Q[(yt == meant) & known][:, meant], here.sum()))
            print(f"  tone {said} for {meant}:", verdicts(p[-1], q[-1]))
print("said wrong     -> good / unsure / off", verdicts(np.concatenate(p), np.concatenate(q)))

scale, net = clf[0], clf[1]
r = lambda a: np.round(a, 3).tolist()  # noqa: E731
weights = {
    "mean": r(scale.mean_), "scale": r(scale.scale_),
    "hidden": r(net.coefs_[0].T), "hiddenBias": r(net.intercepts_[0]),
    "out": r(net.coefs_[1].T), "outBias": r(net.intercepts_[1]),
}
with open(out, "w") as f:
    f.write("// Written by tools/train-tones; do not edit by hand.\n")
    f.write(f"export default {json.dumps(weights, separators=(',', ':'))};\n")
