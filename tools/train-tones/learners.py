"""Learners of Mandarin whose tones were judged by three teachers:
python learners.py <OMPAL-corpus folder> <work folder>, then units.ts reads the result."""
import json
import os
import sys

from opencc import OpenCC

source, work = sys.argv[1:3]
simple = OpenCC("t2s")
people = sorted({f[:6] for f in json.load(open(f"{source}/non-native_scores.json"))})
out = []
for name in ("non-native_scores-detail.json", "native_scores.json"):
    for id, q in json.load(open(f"{source}/{name}")).items():
        votes = [w["tone"] if isinstance(w["tone"], list) else [w["tone"]] for w in q["words"]]
        n = people.index(id[:6]) if id[:6] in people else -1
        # Every fourth learner is only ever used for the exam.
        use = "native" if n < 0 else "exam" if n % 4 == 1 else "limits" if n % 8 == 3 else "train"
        out.append({"id": id, "sp": id[:6], "use": use, "text": simple.convert(q["text"]),
                    "right": [sum(int(v) for v in w) / len(w) for w in votes]})
        link = f"{work}/wav/{id}.wav"
        if not os.path.exists(link):
            os.symlink(f"{os.path.abspath(source)}/wav/SPEAKER{id[1:3]}{id[3:6]}/{id}.wav", link)
json.dump(out, open(f"{work}/ompal.json", "w"), ensure_ascii=False)
