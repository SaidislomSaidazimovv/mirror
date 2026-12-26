"""Two small networks over what `front.hear` returns.

`sounds` reads the 40 mel bands and says which unit is heard in each frame; the
app uses it to find the syllables. `tones` reads only pitch and loudness, never
which word is said, so that it cannot guess the tone from the word."""
import jax
import jax.numpy as jnp

DILATIONS = (1, 2, 4, 8, 1)
PIECES = 4


def dense(key, a, b, scale=1.0):
    return {"w": jax.random.normal(key, (a, b)) * scale / jnp.sqrt(a), "b": jnp.zeros(b)}


def go(p, x):
    return x @ p["w"] + p["b"]


def shift(x, d):
    """x delayed (d > 0) or advanced along time, zeros outside."""
    return jnp.pad(x, ((0, 0), (max(d, 0), max(-d, 0)), (0, 0)))[:, max(-d, 0):][:, : x.shape[1]]


def near(x, d):
    return jnp.concatenate([shift(x, d), x, shift(x, -d)], -1)


def body(key, size, width):
    k = jax.random.split(key, 2 + 3 * len(DILATIONS))
    return {
        "in": dense(k[0], size * 3, width, 1.4),
        "blocks": [
            {"conv": dense(k[3 * i + 1], width * 3, width, 1.4), "sum": dense(k[3 * i + 2], width * 2, width, 0.5), "out": dense(k[3 * i + 3], width, width, 0.5)}
            for i in range(len(DILATIONS))
        ],
    }


def run(p, x, mask):
    """mask: 1 where there is sound data, 0 after the end."""
    m = mask[..., None]
    h = jax.nn.relu(go(p["in"], near(x, 1))) * m
    count = m.sum(1) + 1e-6
    for d, b in zip(DILATIONS, p["blocks"]):
        mean = h.sum(1) / count
        dev = jnp.sqrt(((h - mean[:, None]) ** 2 * m).sum(1) / count + 1e-5)
        # Every frame knows the whole recording: how high this voice is, how loud the room.
        g = go(b["sum"], jnp.concatenate([mean, dev], -1))[:, None]
        h = (h + go(b["out"], jax.nn.relu(go(b["conv"], near(h, d)) + g))) * m
    return h


def sounds_init(key, width, units):
    a, b = jax.random.split(key)
    return {"body": body(a, 40, width), "out": dense(b, width, units, 0.1)}


def sounds(p, x, mask):
    return go(p["out"], run(p["body"], x, mask))


def tones_init(key, width):
    k = jax.random.split(key, 5)
    return {
        "body": body(k[0], 73, width),
        "cut": dense(k[1], width * PIECES + 1, width, 1.4),
        "talk": [dense(k[2], width * 3, width, 1.0), dense(k[3], width * 3, width, 1.0)],
        "out": dense(k[4], width, 5, 0.1),
    }


def pieces(h, spans):
    """Mean of each quarter of each syllable, with exact edges."""
    c = jnp.concatenate([jnp.zeros_like(h[:, :1]), jnp.cumsum(h, 1)], 1)
    a, b = spans[..., :1], spans[..., 1:]
    edge = jnp.clip(a + (b - a) * jnp.arange(PIECES + 1) / PIECES, 0, h.shape[1])  # (N, S, 5)
    low = jnp.minimum(jnp.floor(edge).astype(int), h.shape[1] - 1)
    w = (edge - low)[..., None]
    pick = jax.vmap(lambda c, i: c[i])
    at = pick(c, low) * (1 - w) + pick(c, low + 1) * w
    size = jnp.maximum(edge[..., 1:] - edge[..., :-1], 1e-3)[..., None]
    return ((at[:, :, 1:] - at[:, :, :-1]) / size).reshape(*spans.shape[:2], -1)


def tones(p, x, mask, spans, there):
    """there: 1 for real syllables, 0 for padding."""
    t = there[..., None]
    h = run(p["body"], x, mask)
    size = jnp.log(jnp.maximum(spans[..., 1:] - spans[..., :1], 1.0))
    usual = (size * t).sum(1, keepdims=True) / jnp.maximum(t.sum(1, keepdims=True), 1)
    s = jax.nn.relu(go(p["cut"], jnp.concatenate([pieces(h, spans), size - usual], -1))) * t
    for q in p["talk"]:
        s = (s + jax.nn.relu(go(q, near(s, 1)))) * t
    return go(p["out"], s)
