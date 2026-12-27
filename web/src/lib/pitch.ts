import { clarity, hear, HOP, MELODY, STEPS, VOICE } from "@/lib/hearing";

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
const WINDOW = 640; // 40 ms
const MIN_HZ = 75;
const MAX_HZ = 500;
/** Cost of starting or stopping the voice. */
const SWITCH = 0.2;
/** Steps (of half a semitone) a voice may move in 10 ms. */
const REACH = 5;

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
  /** Semitones from the speaker's median; null while no voice is heard. */
  st: (number | null)[];
  /** That median, in Hz. */
  middle: number;
  /** 0..1 against the loudest frame. */
  amp: number[];
}

/** The strongest unbroken line up the pitch ladder of lib/hearing.ts. Looking
 *  at the whole recording at once finds a voice in noise where frame by frame
 *  there is too little of it. */
export function pitchTrack(samples: Float32Array): PitchTrack {
  const none: PitchTrack = { st: [], middle: 0, amp: [] };
  const { melody } = hear(samples);
  const n = melody.rows;
  const rows = Array.from({ length: n }, (_, t) => melody.v.subarray(t * MELODY + 1, (t + 1) * MELODY));
  const clear = clarity(melody);
  if (clear < VOICE) return none;

  // Being on step s earns its strength less the entry fee; moving a step costs
  // a little, starting or stopping the voice more. Step STEPS means silence.
  const fee = Math.max(VOICE, clear * 0.4);
  let best = new Float64Array(STEPS + 1);
  const from = rows.map((row) => {
    const next = new Float64Array(STEPS + 1);
    const back = new Int16Array(STEPS + 1).fill(STEPS);
    next[STEPS] = best[STEPS];
    for (let s = 0; s < STEPS; s++) {
      if (best[s] - SWITCH > next[STEPS]) {
        next[STEPS] = best[s] - SWITCH;
        back[STEPS] = s;
      }
      next[s] = best[STEPS] - SWITCH;
      for (let k = Math.max(0, s - REACH); k <= Math.min(STEPS - 1, s + REACH); k++) {
        const v = best[k] - 0.03 * Math.abs(k - s);
        if (v > next[s]) {
          next[s] = v;
          back[s] = k;
        }
      }
      next[s] += row[s] - fee;
    }
    best = next;
    return back;
  });
  const step = new Array<number | null>(n).fill(null);
  for (let t = n - 1, s = best.indexOf(Math.max(...best)); t >= 0; t--) {
    if (s < STEPS) {
      // Between two steps the peak leans towards the stronger neighbour.
      const [a, b, c] = [rows[t][s - 1] ?? 0, rows[t][s], rows[t][s + 1] ?? 0];
      const bend = a - 2 * b + c;
      step[t] = s + (bend < 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * bend))) : 0);
    }
    s = from[t][s];
  }
  const voiced = step.filter((v) => v !== null);
  if (voiced.length < 15) return none;
  const mid = median(voiced);

  const rms = rows.map((_, t) => {
    const part = samples.subarray(Math.max(0, t * HOP - WINDOW / 2), t * HOP + WINDOW / 2);
    return Math.sqrt(part.reduce((e, v) => e + v * v, 0) / WINDOW);
  });
  const peak = rms.reduce((a, b) => Math.max(a, b), 1e-9);
  return { st: step.map((v) => (v === null ? null : (v - mid) / 2)), middle: 65 * 2 ** (mid / 24), amp: rms.map((v) => v / peak) };
}

export function pitchContour(samples: Float32Array): PitchPoint[] {
  const { st, amp } = pitchTrack(samples);
  const first = st.findIndex((v) => v !== null);
  const last = st.length - 1 - [...st].reverse().findIndex((v) => v !== null);
  if (first < 0 || last <= first) return [];
  return st.flatMap((v, i) => (v === null ? [] : [{ t: i / 100, x: (i - first) / (last - first), st: v, amp: amp[i] }]));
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

/** The recording as mono samples, 16 kHz unless asked otherwise. */
export async function decodeMono(url: string, rate = RATE): Promise<Float32Array> {
  const bytes = await (await fetch(url)).arrayBuffer();
  // An offline context decodes and resamples to its own rate in one step.
  const ctx = new OfflineAudioContext(1, 1, rate);
  const audio = await ctx.decodeAudioData(bytes);
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += data[i] / audio.numberOfChannels;
  }
  return mono;
}

const measure = async (url: string) => pitchContour(await decodeMono(url));
