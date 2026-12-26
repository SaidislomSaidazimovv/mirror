"""Makes a clean studio phrase sound like a learner's phone: noise, echo, a
small microphone, whispering distance, shouting, another voice, a slower pace."""
import glob
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt

RATE = 16000


def read(path):
    with wave.open(path) as w:
        assert w.getframerate() == RATE, path
        return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768


def rms(x):
    return np.sqrt((x ** 2).mean()) + 1e-9


def speech_level(x):
    """Loudness of the voiced part, so that silence does not flatter the noise ratio."""
    n = len(x) // 400
    e = np.sort((x[: n * 400].reshape(n, 400) ** 2).mean(1))
    return np.sqrt(e[len(e) // 2:].mean()) + 1e-9


class Noise:
    def __init__(self, folders, voices):
        self.clips = [read(p) for f in folders for p in sorted(glob.glob(f))]
        self.clips = [c for c in self.clips if len(c) > RATE // 2 and rms(c) > 1e-4]
        self.voices = voices

    def take(self, r, x, n):
        x = np.tile(x, n // len(x) + 1) if len(x) < n else x
        at = r.integers(0, len(x) - n + 1)
        return x[at:at + n]

    def make(self, r, n):
        kind = r.random()
        if kind < 0.6:
            return self.take(r, self.clips[r.integers(len(self.clips))], n)
        if kind < 0.8:  # people talking
            out = np.zeros(n, np.float32)
            for _ in range(r.integers(2, 9)):
                v = self.take(r, read(self.voices[r.integers(len(self.voices))]), n)
                out += v / rms(v) * r.uniform(0.5, 1)
            return out
        spectrum = np.fft.rfft(r.standard_normal(n))  # hiss to rumble
        spectrum *= np.maximum(np.arange(len(spectrum)), 20 * n / RATE) ** -r.uniform(0, 1.2)
        return np.fft.irfft(spectrum, n).astype(np.float32)


def echo(r, x):
    n = int(RATE * r.uniform(0.1, 0.6))
    h = r.standard_normal(n) * 10 ** (-3 * np.arange(n) / n)
    h[: int(RATE * r.uniform(0.002, 0.012))] = 0
    h *= r.uniform(0.2, 1.1) / np.sqrt((h ** 2).sum())
    h[0] = 1
    return fftconvolve(x, h)[: len(x)].astype(np.float32)


def microphone(r, x):
    if r.random() < 0.6:
        x = sosfilt(butter(2, r.uniform(60, 350), "high", fs=RATE, output="sos"), x)
    if r.random() < 0.3:
        x = sosfilt(butter(4, r.uniform(3000, 7500), "low", fs=RATE, output="sos"), x)
    return x.astype(np.float32)


def device(r, x):
    """Quiet recordings lose detail to rounding, shouted ones are cut off."""
    kind = r.random()
    x = x / (np.abs(x).max() + 1e-9)
    if kind < 0.25:
        return np.round(x * 10 ** r.uniform(1.3, 3.5)) / 32768
    if kind < 0.35:
        return np.clip(x * r.uniform(1.2, 4), -1, 1)
    return x


def voice(r, x):
    """Another speaker: everything higher and faster, or lower and slower."""
    up = int(r.integers(80, 126))
    return resample_poly(x, 100, up).astype(np.float32), 100 / up


def spoil(r, noise, x, snr=None):
    if r.random() < 0.35:
        x = echo(r, x)
    if snr is None:
        snr = r.uniform(-5, 30) if r.random() < 0.8 else None
    if snr is not None:
        n = noise.make(r, len(x))
        x = x + n * (speech_level(x) / rms(n) * 10 ** (-snr / 20))
    return device(r, microphone(r, x))
