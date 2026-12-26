"""Real wrong tones: one syllable of a phrase gets the melody of another tone,
taken from the same speaker, and the voice is rebuilt with it.
python swap.py <work folder> <sounds.pkl> <tones.pkl ...>"""
import json
import pickle
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

from augment import read, rms, speech_level
from front import hear
from judge import GOOD, OFF, together
from line_up import line_up, sounds
from resing import analyse, build, draw, lines, middle, paste, smooth


HOW = ("own", "other", "textbook", "own slow", "text slow")


def one(job):
    work, i, e, ear, tone = job
    r = np.random.default_rng(i)
    x = read(f"{work}/exam/{i}-clean.wav")
    f, env, air = analyse(x)
    spans, _ = line_up(sounds(ear, hear(x)[:, :40]), e["units"])
    # Only melodies that are plain to begin with say which tone was sung.
    plain = together(tone, hear(x)[:, 40:], spans)[np.arange(len(spans)), np.maximum(e["tones"], 0)] > 0.6
    found = {k: q for k, q in lines(f, spans / 100, e["tones"]).items() if e["tones"][k] > 0}
    out = []
    pairs = [(k, m) for k in found for m in found if plain[m] and e["tones"][m] != e["tones"][k] and k != m]
    if not pairs:
        return out
    for how in HOW:
        k, m = pairs[r.integers(len(pairs))]
        g = f.copy()
        if how == "other":
            paste(g, found[k], found[m][2])
        if how.startswith("text"):
            if len(found[k][2]) < 16:
                continue
            draw(r, g, found[k], e["tones"][m], middle(f))
        at = np.arange(int(len(g) * 1.5)) * 2 // 3 if how.endswith("slow") else np.arange(len(g))
        y = build(smooth(g, 2)[at], env[at], air[at])
        for snr in (None, 10):
            z = y if snr is None else y + (n := r.standard_normal(len(y)).astype(np.float32)) * speech_level(y) / rms(n) * 10 ** (-snr / 20)
            h = hear(z)
            s, _ = line_up(sounds(ear, h[:, :40]), e["units"])
            out.append((how, snr, together(tone, h[:, 40:], s)[k], e["tones"][k], e["tones"][m]))
    return out


if __name__ == "__main__":
    work = sys.argv[1]
    ear, *tone = (pickle.load(open(p, "rb")) for p in sys.argv[2:])
    exam = json.load(open(f"{work}/exam.json"))
    with ProcessPoolExecutor(3) as pool:
        got = [q for rows in pool.map(one, [(work, i, e, ear, tone) for i, e in enumerate(exam)], chunksize=10) for q in rows]
    pickle.dump(got, open(f"{work}/swapped.pkl", "wb"))
    for k in (1, 2, 3, 4):
        for m in (1, 2, 3, 4):
            q = [g[2] for g in got if g[0] == "other" and g[3:] == (k, m)]
            if q:
                print(f"meant {k} sung {m}: {len(q)} heard {np.bincount(np.argmax(q, 1), minlength=5)} off {np.mean([p[k] < OFF[k] for p in q]):.2f} good {np.mean([p[k] >= GOOD for p in q]):.2f}")
    for how in HOW:
        for snr in (None, 10):
            q = [g for g in got if g[0] == how and g[1] == snr]
            p = np.array([g[2][g[3]] for g in q])
            heard = np.mean([g[2].argmax() == g[3 if how.startswith("own") else 4] for g in q])
            print(f"rebuilt, {how:9} noise {snr}", len(q),
                  f"good {(p >= GOOD).mean():.2f} off {(p < OFF[[g[3] for g in q]]).mean():.2f} | heard as sung {heard:.2f}")
