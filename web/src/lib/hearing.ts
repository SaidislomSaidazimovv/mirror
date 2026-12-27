/**
 * Turns sound into what the networks see: 100 frames a second, each 40 mel
 * bands, the loudness and a 72-step ladder of pitches. The ladder keeps every
 * possible pitch with its strength instead of picking one, so a voice stays
 * visible under noise that makes a pitch tracker fail.
 *
 * Must compute the same as tools/train-tones/front.py, which the networks
 * learned from; e2e/logic.spec.ts holds a check.
 */
const RATE = 16_000;
export const HOP = 160;
const FFT = 2048;
const WINDOW = 1024;
const MEL_FFT = 512;
const MEL_WINDOW = 400;
export const BANDS = 40;
export const STEPS = 72;
/** Loudness and the ladder. */
export const MELODY = 1 + STEPS;

/** Rows of numbers in one block of memory. */
export interface Grid {
  rows: number;
  cols: number;
  v: Float32Array;
}

const hann = (n: number) => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

function makeFft(n: number) {
  const cos = Float64Array.from({ length: n / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / n));
  const sin = Float64Array.from({ length: n / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / n));
  return (re: Float64Array, im: Float64Array) => {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len / 2;
      const step = n / len;
      for (let a = 0; a < n; a += len) {
        for (let k = 0; k < half; k++) {
          const [c, s] = [cos[k * step], sin[k * step]];
          const b = a + k + half;
          const x = re[b] * c - im[b] * s;
          const y = re[b] * s + im[b] * c;
          re[b] = re[a + k] - x;
          im[b] = im[a + k] - y;
          re[a + k] += x;
          im[a + k] += y;
        }
      }
    }
  };
}

/** A sparse column: which spectrum lines count, and how much. */
interface Column {
  at: number[];
  w: number[];
}

function melColumns(): Column[] {
  const mel = (f: number) => 2595 * Math.log10(1 + f / 700);
  const edge = Array.from({ length: BANDS + 2 }, (_, i) => {
    const m = mel(60) + ((mel(7600) - mel(60)) * i) / (BANDS + 1);
    return ((700 * (10 ** (m / 2595) - 1)) / RATE) * MEL_FFT;
  });
  return Array.from({ length: BANDS }, (_, b) => {
    const [lo, mid, hi] = [edge[b], edge[b + 1], edge[b + 2]];
    const c: Column = { at: [], w: [] };
    for (let k = 0; k <= MEL_FFT / 2; k++) {
      const w = Math.min((k - lo) / (mid - lo), (hi - k) / (hi - mid));
      if (w > 0) {
        c.at.push(k);
        c.w.push(w);
      }
    }
    return c;
  });
}

/** Peaks at the multiples of a pitch count for it, energy half-way between
 *  them counts against. */
function ladderColumns(): Column[] {
  const TOP = 3000;
  return Array.from({ length: STEPS }, (_, j) => {
    const p = 65 * 2 ** (j / 24);
    const half = Math.min(p / 4, 24);
    const dense = new Float64Array(FFT / 2 + 1);
    for (let h = 1; h <= Math.floor(Math.min(16, TOP / p)); h++) {
      const w = 0.86 ** (h - 1);
      for (const [at, sign] of [[h * p, 1], [(h - 0.5) * p, -0.5], [(h + 0.5) * p, -0.5]]) {
        const from = Math.max(0, Math.floor(((at - half) * FFT) / RATE));
        for (let k = from; k <= ((at + half) * FFT) / RATE + 1; k++) {
          dense[k] += (w * sign * Math.max(0, 1 - Math.abs((k * RATE) / FFT - at) / half)) / ((half * FFT) / RATE);
        }
      }
    }
    const norm = Math.sqrt(dense.reduce((s, v) => s + v * v, 0));
    const c: Column = { at: [], w: [] };
    dense.forEach((v, k) => {
      if (v !== 0) {
        c.at.push(k);
        c.w.push(v / norm);
      }
    });
    return c;
  });
}

let tables: ReturnType<typeof build> | null = null;
function build() {
  const ladder = ladderColumns();
  return {
    mel: melColumns(),
    ladder,
    top: Math.max(...ladder.map((c) => c.at[c.at.length - 1])) + 1,
    hann: hann(WINDOW),
    melHann: hann(MEL_WINDOW),
    fft: makeFft(FFT),
    melFft: makeFft(MEL_FFT),
  };
}

const dot = (c: Column, v: Float64Array) => {
  let s = 0;
  for (let i = 0; i < c.at.length; i++) s += c.w[i] * v[c.at[i]];
  return s;
};

/** Sound at 16 kHz to mel bands (for the words) and melody (for the tones). */
export function hear(sound: Float32Array): { mel: Grid; melody: Grid } {
  tables ??= build();
  const t = tables;
  const n = Math.floor(sound.length / HOP);
  const mel: Grid = { rows: n, cols: BANDS, v: new Float32Array(n * BANDS) };
  const melody: Grid = { rows: n, cols: MELODY, v: new Float32Array(n * MELODY) };
  const peak = sound.reduce((m, v) => Math.max(m, Math.abs(v)), 0) + 1e-9;

  const spectrum = (row: number, window: Float64Array, size: number, fft: typeof t.fft, out: Float64Array) => {
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    const start = row * HOP - window.length / 2;
    for (let i = 0; i < window.length; i++) re[i] = ((sound[start + i] ?? 0) / peak) * window[i];
    fft(re, im);
    for (let k = 0; k < out.length; k++) out[k] = re[k] ** 2 + im[k] ** 2;
  };

  const power = new Float64Array(MEL_FFT / 2 + 1);
  const lines = new Float64Array(t.top);
  for (let r = 0; r < n; r++) {
    spectrum(r, t.melHann, MEL_FFT, t.melFft, power);
    for (let b = 0; b < BANDS; b++) mel.v[r * BANDS + b] = Math.log(dot(t.mel[b], power) + 1e-5);
    let loud = 0;
    for (let k = 3; k < 130; k++) loud += power[k];
    melody.v[r * MELODY] = Math.log(loud + 1e-4);

    spectrum(r, t.hann, FFT, t.fft, lines);
    let energy = 0;
    for (let k = 0; k < t.top; k++) {
      lines[k] = lines[k] ** 0.25; // square root of the magnitude
      energy += lines[k] ** 2;
    }
    const scale = Math.sqrt(energy) + 0.05;
    for (let s = 0; s < STEPS; s++) melody.v[r * MELODY + 1 + s] = dot(t.ladder[s], lines) / scale;
  }
  centre(mel, BANDS);
  centre(melody, 1);
  return { mel, melody };
}

/** Below this clarity nobody is speaking. */
export const VOICE = 0.09;

/** How well the clearest tenth of a recording, or that many frames of it, fits
 *  some pitch. */
export function clarity({ rows, cols, v }: Grid, frames = Math.ceil(rows * 0.1)): number {
  const tops = Array.from({ length: rows }, (_, t) => {
    let top = 0;
    for (let i = t * cols + 1; i < (t + 1) * cols; i++) top = Math.max(top, v[i]);
    return top;
  }).sort((a, b) => a - b);
  return tops[rows - frames] ?? 0;
}

/** Takes the average of the recording out of the first columns. */
function centre({ rows, cols, v }: Grid, first: number) {
  for (let c = 0; c < first; c++) {
    let mean = 0;
    for (let r = 0; r < rows; r++) mean += v[r * cols + c] / rows;
    for (let r = 0; r < rows; r++) v[r * cols + c] = (v[r * cols + c] - mean) / 4;
  }
}
