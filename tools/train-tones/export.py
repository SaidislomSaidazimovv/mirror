"""Packs the networks for the browser, one byte per weight:
python export.py <sounds.pkl> <tones.pkl ...> ../../web/public/models/ear.bin"""
import pickle
import struct
import sys

import numpy as np


def order(net):
    """The order in which web/src/lib/nets.ts reads them."""
    yield net["body"]["in"]
    for b in net["body"]["blocks"]:
        yield from (b["conv"], b["sum"], b["out"])
    if "cut" in net:
        yield net["cut"]
        yield from net["talk"]
    yield net["out"]


def pack(d):
    w = np.asarray(d["w"], np.float32)
    scale = np.abs(w).max(0) / 127 + 1e-12
    q = np.round(w / scale).astype(np.int8).tobytes()
    head = struct.pack("<II", *w.shape) + scale.astype("<f4").tobytes() + np.asarray(d["b"], "<f4").tobytes()
    return head + q + b"\0" * (-len(q) % 4)


def rounded(net):
    """The same network after packing, to measure what the browser runs."""
    for d in order(net):
        w = np.asarray(d["w"], np.float32)
        scale = np.abs(w).max(0) / 127 + 1e-12
        d["w"] = np.round(w / scale) * scale
    return net


if __name__ == "__main__":
    out = b"".join(pack(d) for path in sys.argv[1:-1] for d in order(pickle.load(open(path, "rb"))))
    open(sys.argv[-1], "wb").write(out)
    print(len(out) // 1024, "KB")
