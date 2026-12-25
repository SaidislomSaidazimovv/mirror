/**
 * Pitch contour of a recording, measured from the audio itself. This is the
 * only place Mirror looks at tone directly: speech recognition guesses the
 * likeliest sentence and can hide a wrong tone.
 */
export interface PitchPoint {
  /** 0..1 between the first and last voiced frame. */
  x: number;
  /** Semitones from the speaker's own median, so voices are comparable. */
  st: number;
}

const RATE = 16_000;
const HOP = 160; // 10 ms
const WINDOW = 640; // 40 ms
const MIN_HZ = 75;
const MAX_HZ = 500;

/** Fundamental frequency of one window by YIN, or 0 when it is unvoiced. */
function frameHz(x: Float32Array, start: number): number {
  const minLag = Math.floor(RATE / MAX_HZ);
  const maxLag = Math.ceil(RATE / MIN_HZ);
  const diff = new Float32Array(maxLag + 2);
  let sum = 0;
  for (let lag = 1; lag <= maxLag + 1; lag++) {
    let acc = 0;
    for (let i = 0; i < WINDOW; i++) {
      const delta = x[start + i] - x[start + i + lag];
      acc += delta * delta;
    }
    sum += acc;
    diff[lag] = sum > 0 ? (acc * lag) / sum : 1;
  }
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (diff[lag] > 0.15) continue;
    while (lag < maxLag && diff[lag + 1] < diff[lag]) lag++;
    const [a, b, c] = [diff[lag - 1], diff[lag], diff[lag + 1]];
    const bend = a - 2 * b + c;
    return RATE / (lag + (bend ? (a - c) / (2 * bend) : 0));
  }
  return 0;
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

export function pitchContour(samples: Float32Array): PitchPoint[] {
  const span = WINDOW + Math.ceil(RATE / MIN_HZ) + 2;
  const frames: { hz: number; rms: number }[] = [];
  for (let s = 0; s + span < samples.length; s += HOP) {
    let energy = 0;
    for (let i = 0; i < WINDOW; i++) energy += samples[s + i] ** 2;
    frames.push({ hz: 0, rms: Math.sqrt(energy / WINDOW) });
  }
  const peak = frames.reduce((m, f) => Math.max(m, f.rms), 0);
  if (peak < 0.003) return [];
  frames.forEach((f, i) => {
    if (f.rms > peak * 0.08) f.hz = frameHz(samples, i * HOP);
  });

  // Drop isolated frames and octave jumps: they are tracking errors.
  const voiced = frames.map((f) => f.hz).filter((hz) => hz > 0);
  if (voiced.length < 15) return [];
  const mid = median(voiced);
  const st = frames.map((f, i) => {
    const near = frames.slice(Math.max(0, i - 2), i + 3).map((n) => n.hz).filter((hz) => hz > 0);
    if (!f.hz || near.length < 3) return null;
    const value = 12 * Math.log2(median(near) / mid);
    return Math.abs(value) > 14 ? null : value;
  });
  const first = st.findIndex((v) => v !== null);
  const last = st.length - 1 - [...st].reverse().findIndex((v) => v !== null);
  if (first < 0 || last <= first) return [];
  return st.flatMap((v, i) => (v === null ? [] : [{ x: (i - first) / (last - first), st: v }]));
}

export async function contourFromUrl(url: string): Promise<PitchPoint[]> {
  const bytes = await (await fetch(url)).arrayBuffer();
  // An offline context decodes and resamples to its own rate in one step.
  const ctx = new OfflineAudioContext(1, 1, RATE);
  const audio = await ctx.decodeAudioData(bytes);
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += data[i] / audio.numberOfChannels;
  }
  return pitchContour(mono);
}
