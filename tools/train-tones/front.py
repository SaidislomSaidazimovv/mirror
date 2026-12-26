"""What the networks see: 100 frames a second, each 40 mel bands, the loudness
and a 72-step ladder of pitches. web/src/lib/hearing.ts computes the same;
`python front.py` writes the tables and a check for it."""
import numpy as np

RATE, HOP, FFT, WINDOW = 16000, 160, 2048, 1024
MEL_WINDOW, BANDS, STEPS, LOW = 400, 40, 72, 65.0
HANN = np.hanning(WINDOW + 1)[:-1].astype(np.float32)
MEL_HANN = np.hanning(MEL_WINDOW + 1)[:-1].astype(np.float32)
PITCHES = LOW * 2 ** (np.arange(STEPS) / 24)


def _mel():
    mel = lambda f: 2595 * np.log10(1 + f / 700)
    edge = 700 * (10 ** (np.linspace(mel(60), mel(7600), BANDS + 2) / 2595) - 1) / RATE * 512
    k = np.arange(257)[:, None]
    return np.maximum(0, np.minimum((k - edge[:-2]) / (edge[1:-1] - edge[:-2]), (edge[2:] - k) / (edge[2:] - edge[1:-1]))).astype(np.float32)


def _ladder():
    """How well a spectrum fits the harmonics of each pitch: peaks at its
    multiples count for it, energy half-way between them counts against."""
    top = 3000
    f = np.arange(FFT // 2 + 1) * RATE / FFT
    m = np.zeros((len(f), STEPS), np.float32)
    for j, p in enumerate(PITCHES):
        for h in range(1, int(min(16, top / p)) + 1):
            w = 0.86 ** (h - 1)
            half = np.minimum(p / 4, 24)
            for at, sign in ((h * p, 1.0), ((h - 0.5) * p, -0.5), ((h + 0.5) * p, -0.5)):
                m[:, j] += w * sign * np.maximum(0, 1 - np.abs(f - at) / half) / (half * FFT / RATE)
        m[:, j] /= np.sqrt((m[:, j] ** 2).sum())
    return m


MEL, LADDER = _mel(), _ladder()
TOP = int(np.nonzero(LADDER.any(1))[0].max()) + 1


def frames(x, size):
    """Windows centred on 0, 10, 20 ms..."""
    n = len(x) // HOP
    pad = np.concatenate([np.zeros(size // 2, np.float32), x, np.zeros(size, np.float32)])
    return np.lib.stride_tricks.sliding_window_view(pad, size)[::HOP][:n]


def hear(x):
    """(frames, 113) values, mostly within -1..1."""
    x = x.astype(np.float32)
    x = x / (np.abs(x).max() + 1e-9)
    p = np.abs(np.fft.rfft(frames(x, MEL_WINDOW) * MEL_HANN, 512)) ** 2
    mel = np.log(p.astype(np.float32) @ MEL + 1e-5)
    loud = np.log(p[:, 3:130].sum(1) + 1e-4)
    mag = np.sqrt(np.abs(np.fft.rfft(frames(x, WINDOW) * HANN, FFT)[:, :TOP])).astype(np.float32)
    pitch = mag @ LADDER[:TOP] / (np.sqrt((mag ** 2).sum(1, keepdims=True)) + 0.05)
    mel = (mel - mel.mean(0)) / 4
    return np.concatenate([mel, ((loud - loud.mean()) / 4)[:, None], pitch], 1).astype(np.float32)
