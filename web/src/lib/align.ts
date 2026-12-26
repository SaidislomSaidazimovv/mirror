/**
 * Finds where each syllable of the model recording falls in the learner's.
 * Both say the same sentence, so one is stretched onto the other by sound
 * (mel cepstra + dynamic time warping). Pitch plays no part in the matching.
 */
const RATE = 16_000;
export const HOP = 160; // 10 ms, the same clock as pitchTrack
const WINDOW = 400;
const FFT = 512;
const BANDS = 26;
const COEFFS = 13;

const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700);
const unmel = (m: number) => 700 * (10 ** (m / 2595) - 1);
const EDGES = Array.from({ length: BANDS + 2 }, (_, i) =>
  (unmel(mel(80) + ((mel(7600) - mel(80)) * i) / (BANDS + 1)) / RATE) * FFT
);
const HANN = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)));

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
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
    const angle = (-2 * Math.PI) / len;
    for (let k = 0; k < len / 2; k++) {
      const [c, s] = [Math.cos(angle * k), Math.sin(angle * k)];
      for (let a = k; a < n; a += len) {
        const b = a + len / 2;
        const [x, y] = [re[b] * c - im[b] * s, re[b] * s + im[b] * c];
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}

/** Speech frames only, each with its place in the recording. */
interface Frames {
  at: number[];
  v: Float64Array[];
}

function cepstra(x: Float32Array): Frames {
  const count = Math.max(0, Math.floor((x.length - WINDOW) / HOP) + 1);
  const energy = new Float64Array(count);
  const all: Float64Array[] = [];
  for (let f = 0; f < count; f++) {
    const re = new Float64Array(FFT);
    const im = new Float64Array(FFT);
    for (let i = 0; i < WINDOW; i++) {
      const s = x[f * HOP + i];
      energy[f] += s * s;
      re[i] = (s - 0.97 * (i ? x[f * HOP + i - 1] : 0)) * HANN[i];
    }
    fft(re, im);
    const bands = new Float64Array(BANDS);
    for (let b = 0; b < BANDS; b++) {
      const [lo, mid, hi] = [EDGES[b], EDGES[b + 1], EDGES[b + 2]];
      let sum = 0;
      for (let k = Math.ceil(lo); k < hi && k <= FFT / 2; k++) {
        sum += (re[k] ** 2 + im[k] ** 2) * (k < mid ? (k - lo) / (mid - lo) : (hi - k) / (hi - mid));
      }
      bands[b] = Math.log(sum + 1e-9);
    }
    all.push(
      Float64Array.from({ length: COEFFS }, (_, c) =>
        bands.reduce((s, v, b) => s + v * Math.cos((Math.PI * c * (b + 0.5)) / BANDS), 0)
      )
    );
  }
  const rms = energy.map((e) => Math.sqrt(e / WINDOW));
  const peak = rms.reduce((a, b) => Math.max(a, b), 0);
  const loud = (f: number) => rms[f] > peak * 0.05;
  // Keep 50 ms around speech: soft consonants fall under the threshold.
  const at = all.map((_, f) => f).filter((f) => {
    for (let k = Math.max(0, f - 5); k <= Math.min(count - 1, f + 5); k++) if (loud(k)) return true;
    return false;
  });
  // Each speaker and microphone is centred and scaled to itself.
  const v = at.map(() => new Float64Array(COEFFS * 2));
  for (let c = 0; c < COEFFS; c++) {
    const mean = at.reduce((s, f) => s + all[f][c], 0) / at.length;
    const dev = Math.sqrt(at.reduce((s, f) => s + (all[f][c] - mean) ** 2, 0) / at.length) || 1;
    at.forEach((f, i) => (v[i][c] = (all[f][c] - mean) / dev));
  }
  for (let i = 0; i < v.length; i++) {
    const [a, b] = [v[Math.max(0, i - 2)], v[Math.min(v.length - 1, i + 2)]];
    for (let c = 0; c < COEFFS; c++) v[i][COEFFS + c] = (b[c] - a[c]) * 0.7;
  }
  return { at, v };
}

export interface Alignment {
  /** Learner time (s) for a model time (s). */
  map: (modelSec: number) => number;
  /** Mean distance along the path; high when the two did not say the same. */
  cost: number;
}

export function align(model: Float32Array, learner: Float32Array): Alignment | null {
  const a = cepstra(model);
  const b = cepstra(learner);
  const [n, m] = [a.v.length, b.v.length];
  if (n < 20 || m < 20) return null;

  const dist = (i: number, j: number) => {
    let s = 0;
    const [p, q] = [a.v[i], b.v[j]];
    for (let c = 0; c < p.length; c++) s += (p[c] - q[c]) ** 2;
    return Math.sqrt(s);
  };
  // Staying on one frame of either side costs a little extra.
  const STAY = 1.15;
  const d = Array.from({ length: n }, () => new Float32Array(m).fill(Infinity));
  const from = Array.from({ length: n }, () => new Uint8Array(m));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const cost = dist(i, j);
      if (i === 0 && j === 0) {
        d[0][0] = cost;
        continue;
      }
      const diagonal = i && j ? d[i - 1][j - 1] + cost : Infinity;
      const up = i ? d[i - 1][j] + cost * STAY : Infinity;
      const left = j ? d[i][j - 1] + cost * STAY : Infinity;
      const best = Math.min(diagonal, up, left);
      d[i][j] = best;
      from[i][j] = best === diagonal ? 0 : best === up ? 1 : 2;
    }
  }

  const sum = new Float64Array(n);
  const hits = new Float64Array(n);
  let steps = 0;
  for (let i = n - 1, j = m - 1; ; ) {
    sum[i] += b.at[j];
    hits[i]++;
    steps++;
    if (i === 0 && j === 0) break;
    const step = from[i][j];
    if (step !== 2) i--;
    if (step !== 1) j--;
  }
  const to = sum.map((s, i) => s / hits[i]);
  return {
    cost: d[n - 1][m - 1] / steps,
    map: (sec) => {
      const f = (sec * RATE - WINDOW / 2) / HOP;
      let i = 0;
      while (i < n - 1 && a.at[i + 1] <= f) i++;
      const next = Math.min(n - 1, i + 1);
      const gap = a.at[next] - a.at[i];
      const t = gap > 0 ? Math.max(0, Math.min(1, (f - a.at[i]) / gap)) : 0;
      return ((to[i] + (to[next] - to[i]) * t) * HOP + WINDOW / 2) / RATE;
    },
  };
}
