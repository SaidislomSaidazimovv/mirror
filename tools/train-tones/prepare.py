"""Unpacks THCHS-30: python prepare.py <parquet folder> <work folder>"""
import glob
import json
import os
import sys

import pyarrow.parquet as pq

source, work = sys.argv[1:3]
os.makedirs(f"{work}/wav", exist_ok=True)
seen = {}
for path in sorted(glob.glob(f"{source}/*.parquet")):
    for batch in pq.ParquetFile(path).iter_batches(batch_size=100):
        for r in batch.to_pylist():
            name = os.path.basename(r["utt_id"])
            if name in seen:
                continue
            with open(f"{work}/wav/{name}.wav", "wb") as f:
                f.write(r["audio"]["bytes"])
            seen[name] = {"id": name, "speaker": r["speaker_id"], **{k: r[k] for k in ("text", "phones", "phone_starts", "phone_ends")}}
with open(f"{work}/thchs.json", "w") as f:
    json.dump(list(seen.values()), f, ensure_ascii=False)
print(len(seen), "sentences")
