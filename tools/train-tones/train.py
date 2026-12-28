"""python train.py sounds|tones <work folder> <example name> <out.pkl> <passes> [width] [start.pkl] [rate]"""
import glob
import json
import pickle
import sys
import time

import jax
import jax.numpy as jnp
import numpy as np
import optax

import nets

what, work, name, out = sys.argv[1:5]
passes, width = int(sys.argv[5]), int(sys.argv[6]) if len(sys.argv) > 6 else 128
parts = sorted(glob.glob(f"{work}/{name}_y*.npz"))
X = [np.load(p.replace("_y", "_x").replace(".npz", ".npy"), mmap_mode="r") for p in parts]
L = [np.load(p) for p in parts]
Y, N, P, T = (np.concatenate([q[k] for q in L]) for k in "ynpt")
R = np.concatenate([q["r"] if "r" in q else np.ones(q["t"].shape, np.float32) for q in L])
where = [(i, j) for i, x in enumerate(X) for j in range(len(x))]
units = len(json.load(open(f"{work}/units.json")))
B, r = 64, np.random.default_rng(0)
total = passes * (len(where) // B)
print(what, len(where), "examples", total, "steps", flush=True)

p = nets.sounds_init(jax.random.PRNGKey(0), width, units) if what == "sounds" else nets.tones_init(jax.random.PRNGKey(0), width)
if len(sys.argv) > 7:
    p = pickle.load(open(sys.argv[7], "rb"))
rate = float(sys.argv[8]) if len(sys.argv) > 8 else 2e-3
opt = optax.chain(optax.clip_by_global_norm(1.0), optax.adamw(optax.warmup_cosine_decay_schedule(rate / 20, rate, 300, total, rate / 100), weight_decay=1e-2))
state = opt.init(p)


def unpack(x):
    x = x.astype(jnp.float32)
    return (x[..., :41] - 128) / 40, (x[..., 41:] - 64) / 250


def loss(p, x, n, y, spans, t, right):
    mel, pitch = unpack(x)
    mask = (jnp.arange(x.shape[1]) < n[:, None]).astype(jnp.float32)
    if what == "sounds":
        lp = jax.nn.log_softmax(nets.sounds(p, mel[..., :40], mask))
        hit = lp.argmax(-1) == y
        wrong = (y >= 100) & (y < 255)
        mask = mask * (y < 255)  # not to be learned from
        said = jnp.take_along_axis(lp, jnp.where(wrong, y - 100, jnp.minimum(y, units - 1))[..., None].astype(int), -1)[..., 0]
        # Teachers say that a sound is wrong, not which one it was.
        ce = jnp.where(wrong, -jnp.log(1 - 0.98 * jnp.exp(said)), -said)
        return (ce * mask).sum() / mask.sum(), (hit * mask).sum() / mask.sum()
    there = (spans[..., 1] > 0).astype(jnp.float32)
    ok = (t >= 0).astype(jnp.float32)
    lp = jax.nn.log_softmax(nets.tones(p, jnp.concatenate([mel[..., 40:], pitch], -1), mask, spans, there))
    hit = lp.argmax(-1) == t
    # Hedged a little, so that the odds stay honest.
    meant = jnp.take_along_axis(lp, jnp.maximum(t, 0)[..., None].astype(int), -1)[..., 0]
    ce = right * (-0.95 * meant - 0.05 * lp.mean(-1))
    # Teachers say that a tone is wrong, not which one it was: any other will do.
    ce -= (1 - right) * jnp.log(1 - 0.98 * jnp.exp(meant))
    return (ce * ok).sum() / ok.sum(), (hit * ok).sum() / ok.sum()


@jax.jit
def step(p, state, *batch):
    (l, a), g = jax.value_and_grad(loss, has_aux=True)(p, *batch)
    u, state = opt.update(g, state, p)
    return optax.apply_updates(p, u), state, l, a


k, t0, seen = 0, time.time(), []
for _ in range(passes):
    order = r.permutation(len(where))
    for i in range(0, len(order) - B + 1, B):
        q = np.sort(order[i:i + B])
        x = np.stack([X[where[j][0]][where[j][1]] for j in q])
        n, y, spans = N[q], Y[q], P[q].copy()
        if what == "sounds":  # cut to the longest, in a few fixed sizes
            pass
        else:  # the app's own edges are never exact
            spans[spans[..., 1] > 0] += r.normal(0, 1.5, (int((spans[..., 1] > 0).sum()), 2))
            spans[..., 1] = np.where(P[q][..., 1] > 0, np.maximum(spans[..., 1], spans[..., 0] + 3), 0)
            y = np.zeros((B, 1), np.uint8)
        top = int(np.ceil(n.max() / 80) * 80)
        p, state, l, a = step(p, state, np.asarray(x[:, :top]), n, y[:, :top], spans, T[q], R[q])
        seen.append((float(l), float(a)))
        k += 1
        if k % 100 == 0:
            m = np.mean(seen[-100:], 0)
            print(f"{k} loss {m[0]:.3f} right {m[1]:.3f} {time.time() - t0:.0f}s", flush=True)
    pickle.dump(jax.tree.map(np.asarray, p), open(out, "wb"))
