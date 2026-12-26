/**
 * Pitch contour of a recording, measured from the audio itself. This is the
 * only place Mirror looks at tone directly: speech recognition guesses the
 * likeliest sentence and can hide a wrong tone.
 */
export interface PitchPoint {
  /** Seconds from the start of the recording; x runs over the voiced part only. */
  t: number;
  /** 0..1 between the first and last voiced frame. */
  x: number;
  /** Semitones from the speaker's own median, so voices are comparable. */
  st: number;
  /** 0..1 loudness against the loudest frame; the ink's thickness. */
  amp: number;
}

/** One live microphone reading. hz is 0 while no voice is heard. */
export interface VoiceSample {
  t: number;
  hz: number;
  rms: number;
}

const RATE = 16_000;
const HOP = 160; // 10 ms
const WINDOW = 640; // 40 ms
const MIN_HZ = 75;
const MAX_HZ = 500;

/** Takes the edge off everything above about 1 kHz. In an "i" those overtones
 *  are strong, and in a gliding voice they drift out of step between two
 *  periods, which looks like no voice at all. */
function soften(x: Float32Array): Float32Array {
  const SIDE = 4;
  let from = x;
  for (let pass = 0; pass < 2; pass++) {
    const to = new Float32Array(x.length);
    let sum = 0;
    for (let i = -SIDE; i < x.length; i++) {
      sum += (from[i + SIDE] ?? 0) - (from[i - SIDE - 1] ?? 0);
      if (i >= 0) to[i] = sum / (2 * SIDE + 1);
    }
    from = to;
  }
  return from;
}

/** Fundamental frequency of one window by YIN, or 0 when it is unvoiced.
 *  `limit` is how irregular a voice may be: breathy speech needs more. */
function frameHz(x: Float32Array, start: number, limit = 0.15): number {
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
    if (diff[lag] > limit) continue;
    while (lag < maxLag && diff[lag + 1] < diff[lag]) lag++;
    const [a, b, c] = [diff[lag - 1], diff[lag], diff[lag + 1]];
    const bend = a - 2 * b + c;
    return RATE / (lag + (bend ? (a - c) / (2 * bend) : 0));
  }
  return 0;
}

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

/** One reading every 10 ms from the start of the recording. */
export interface PitchTrack {
  /** Semitones from the speaker's own median; null where there is no voice. */
  st: (number | null)[];
  /** 0..1 against the loudest frame. */
  amp: number[];
}

export function pitchTrack(samples: Float32Array): PitchTrack {
  const none: PitchTrack = { st: [], amp: [] };
  const span = WINDOW + Math.ceil(RATE / MIN_HZ) + 2;
  const frames: { hz: number; rms: number }[] = [];
  const voice = soften(samples);
  for (let s = 0; s + span < samples.length; s += HOP) {
    let energy = 0;
    for (let i = 0; i < WINDOW; i++) energy += samples[s + i] ** 2;
    frames.push({ hz: 0, rms: Math.sqrt(energy / WINDOW) });
  }
  const peak = frames.reduce((m, f) => Math.max(m, f.rms), 0);
  if (peak < 0.003) return none;
  frames.forEach((f, i) => {
    if (f.rms > peak * 0.08) f.hz = frameHz(voice, i * HOP);
  });

  // Breathy and creaky frames fail the strict test. Take them on a looser one
  // only when they continue a line that the strict test already found.
  const extend = (from: number, to: number, step: number) => {
    for (let i = from; i !== to; i += step) {
      const prev = frames[i - step]?.hz;
      if (frames[i].hz || !prev || frames[i].rms <= peak * 0.08) continue;
      const hz = frameHz(voice, i * HOP, 0.4);
      if (hz && Math.abs(12 * Math.log2(hz / prev)) < 1.5) frames[i].hz = hz;
    }
  };
  extend(1, frames.length, 1);
  extend(frames.length - 2, -1, -1);

  // Drop isolated frames and octave jumps: they are tracking errors.
  const voiced = frames.map((f) => f.hz).filter((hz) => hz > 0);
  if (voiced.length < 15) return none;
  const mid = median(voiced);
  const st = frames.map((f, i) => {
    const near = frames.slice(Math.max(0, i - 2), i + 3).map((n) => n.hz).filter((hz) => hz > 0);
    if (!f.hz || near.length < 3) return null;
    const value = 12 * Math.log2(median(near) / mid);
    return Math.abs(value) > 14 ? null : value;
  });
  // A voice cannot leap 5 semitones in 10 ms: what is left as a stub of under
  // 50 ms on its own is the tracker slipping an octave, not the speaker.
  for (let i = 0; i < st.length; ) {
    let end = i + 1;
    while (end < st.length && st[i] !== null && st[end] !== null && Math.abs(st[end]! - st[end - 1]!) <= 5) end++;
    if (st[i] !== null && end - i < 5) st.fill(null, i, end);
    i = end;
  }
  return { st, amp: frames.map((f) => Math.min(1, f.rms / peak)) };
}

export function pitchContour(samples: Float32Array): PitchPoint[] {
  const { st, amp } = pitchTrack(samples);
  const first = st.findIndex((v) => v !== null);
  const last = st.length - 1 - [...st].reverse().findIndex((v) => v !== null);
  if (first < 0 || last <= first) return [];
  return st.flatMap((v, i) => (v === null ? [] : [{ t: i / 100 + 0.025, x: (i - first) / (last - first), st: v, amp: amp[i] }]));
}

/** Consecutive points, split where the voice stops or the pitch leaps. */
export function splitRuns(points: PitchPoint[], maxGap: number): PitchPoint[][] {
  const runs: PitchPoint[][] = [];
  points.forEach((p, i) => {
    const prev = points[i - 1];
    if (!prev || p.x - prev.x > maxGap || Math.abs(p.st - prev.st) > 5) runs.push([]);
    runs[runs.length - 1].push(p);
  });
  return runs;
}

/** Pitch of the newest moment in a live buffer recorded at `rate`. */
export function livePitch(buffer: Float32Array, rate: number): number {
  const need = WINDOW + Math.ceil(RATE / MIN_HZ) + 2;
  const step = rate / RATE;
  const start = buffer.length - Math.ceil(need * step) - 1;
  if (start < 0) return 0;
  const x = new Float32Array(need);
  for (let i = 0; i < need; i++) {
    const at = start + i * step;
    const k = Math.floor(at);
    x[i] = buffer[k] + (buffer[k + 1] - buffer[k]) * (at - k);
  }
  return frameHz(soften(x), 0, 0.25);
}

/** Live readings on a fixed time axis, so the line is written left to right. */
export function liveContour(samples: VoiceSample[], seconds: number): PitchPoint[] {
  const peak = samples.reduce((m, s) => Math.max(m, s.rms), 0.02);
  const voiced = samples.filter((s) => s.hz > 0 && s.rms > peak * 0.08);
  if (voiced.length < 5) return [];
  const mid = median(voiced.slice(-120).map((s) => s.hz));
  return voiced.map((s) => ({
    t: s.t,
    x: s.t / seconds,
    st: Math.max(-14, Math.min(14, 12 * Math.log2(s.hz / mid))),
    amp: Math.min(1, s.rms / peak),
  }));
}

const measured = new Map<string, Promise<PitchPoint[]>>();

/** Measured once per recording: three screens draw the same line. */
export function contourFromUrl(url: string): Promise<PitchPoint[]> {
  let result = measured.get(url);
  if (!result) {
    result = measure(url);
    measured.set(url, result);
    result.catch(() => measured.delete(url));
  }
  return result;
}

/** The recording as 16 kHz mono samples. */
export async function decodeMono(url: string): Promise<Float32Array> {
  const bytes = await (await fetch(url)).arrayBuffer();
  // An offline context decodes and resamples to its own rate in one step.
  const ctx = new OfflineAudioContext(1, 1, RATE);
  const audio = await ctx.decodeAudioData(bytes);
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += data[i] / audio.numberOfChannels;
  }
  return mono;
}

const measure = async (url: string) => pitchContour(await decodeMono(url));
