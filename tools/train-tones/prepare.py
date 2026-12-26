"""Unpacks up to 110 sentences per speaker: python prepare.py <parquet folder> <work folder>"""
import collections
import glob
import json
import os
import sys

import pyarrow.parquet as pq

source, work = sys.argv[1:3]
os.makedirs(work, exist_ok=True)
taken = collections.Counter()
meta = []
for path in sorted(glob.glob(f"{source}/*.parquet")):
    for batch in pq.ParquetFile(path).iter_batches(batch_size=100):
        for r in batch.to_pylist():
            if taken[r["speaker_id"]] >= 110:
                continue
            taken[r["speaker_id"]] += 1
            name = os.path.basename(r["utt_id"])
            with open(f"{work}/{name}.wav", "wb") as f:
                f.write(r["audio"]["bytes"])
            meta.append({k: r[k] for k in ("utt_id", "text", "phones", "phone_starts", "phone_ends", "speaker_id")})
with open(f"{work}/meta.json", "w") as f:
    json.dump(meta, f, ensure_ascii=False)
print(len(meta), "sentences,", len(taken), "speakers")
