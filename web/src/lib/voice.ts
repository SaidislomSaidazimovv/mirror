import type { Span } from "@/lib/lineUp";
import { pitchTrack, type PitchPoint } from "@/lib/pitch";

/**
 * The learner's own recording with one syllable sung in the right tone. No
 * voice service and no copy of the voice: the periods of the recorded voice
 * are set closer together or further apart (PSOLA), so the sounds, the speed
 * and everything around the syllable stay as they were said.
 */

/** Tones as learners practise them: [share of the syllable, semitones from the
 *  middle of the voice]. tools/train-tones/resing.py teaches with the same. */
const SHAPES: Record<number, [number, number][]> = {
  1: [[0, 4], [1, 4]],
  2: [[0, -2], [0.3, -2.5], [1, 4]],
  3: [[0, -2], [0.5, -7], [1, -6]],
  4: [[0, 5], [0.15, 5], [1, -5]],
};
/** Shorter than this (in 10 ms) a syllable has no room for a melody. */
const SHORTEST = 7;
/** A voice slides from one melody into the next instead of jumping. */
const SLIDE = 1;

function shapeAt(tone: number, x: number): number {
  const points = SHAPES[tone];
  const k = Math.max(1, points.findIndex(([at]) => at >= x));
  const [[x0, y0], [x1, y1]] = [points[k - 1], points[k]];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** The moments at which the voice opens: one per period, found by how well
 *  each period matches the one before it. */
function periods(x: Float32Array, from: number, to: number, periodAt: (i: number) => number): number[] {
  let at = from;
  for (let i = from, end = from + periodAt(from); i < end; i++) if (Math.abs(x[i]) > Math.abs(x[at])) at = i;
  const marks = [at];
  for (;;) {
    const size = periodAt(at);
    const half = Math.round(size / 2);
    let best = -Infinity;
    let next = 0;
    for (let step = Math.round(size * 0.85); step <= size * 1.18; step++) {
      let same = 0;
      let energy = 1e-9;
      for (let i = -half; i <= half; i++) {
        const b = x[at + step + i] ?? 0;
        same += (x[at + i] ?? 0) * b;
        energy += b * b;
      }
      const fit = same / Math.sqrt(energy);
      if (fit > best) [best, next] = [fit, at + step];
    }
    if (next >= to) return marks;
    marks.push(next);
    at = next;
  }
}

export interface Corrected {
  sound: Float32Array;
  /** The melody the syllable was given. */
  line: PitchPoint[];
}

/**
 * Sings the syllable at `span` in `tone` (1-4). `heard` is the recording at
 * 16 kHz, `sound` the same one at `rate`. Null when the syllable is too short
 * or has too little voice in it.
 */
export function correctTone(
  heard: Float32Array,
  sound: Float32Array,
  rate: number,
  span: Span,
  tone: number
): Corrected | null {
  const { st, amp, middle } = pitchTrack(heard);
  if (!st.length || !SHAPES[tone]) return null;
  let a = Math.round(span[0] * 100);
  let b = Math.min(st.length, Math.round(span[1] * 100));
  while (a < b && st[a] === null) a++;
  while (b > a && st[b - 1] === null) b--;
  if (b - a < SHORTEST) return null;

  // The pitch as it was said, with short breaks bridged, and as it should be.
  const said = st.slice(a, b);
  for (let i = 0; i < said.length; i++) {
    if (said[i] !== null) continue;
    let j = i;
    while (said[j] === null) j++;
    const [p, q] = [said[i - 1]!, said[j]!];
    for (let k = i; k < j; k++) said[k] = p + ((q - p) * (k - i + 1)) / (j - i + 1);
  }
  const wanted = (i: number) => (i < a || i >= b ? st[i] ?? null : shapeAt(tone, (i - a) / Math.max(1, b - a - 1)));
  const goal = said.map((_, k) => {
    let sum = 0;
    let n = 0;
    for (let i = a + k - SLIDE; i <= a + k + SLIDE; i++) {
      const v = wanted(i);
      if (v !== null) [sum, n] = [sum + v, n + 1];
    }
    return sum / n;
  });
  const size = (line: (number | null)[]) => (i: number) => {
    const t = Math.max(0, Math.min(line.length - 1, (i / rate) * 100 - a));
    const k = Math.floor(t);
    const v = line[k]! + ((line[k + 1] ?? line[k])! - line[k]!) * (t - k);
    return rate / Math.max(60, Math.min(520, middle * 2 ** (v / 12)));
  };
  const [was, will] = [size(said), size(goal)];
  const marks = periods(sound, Math.round((a / 100) * rate), Math.round((b / 100) * rate), was);
  if (marks.length < 5) return null;

  const [first, last] = [marks[0], marks[marks.length - 1]];
  const sung = new Float32Array(sound.length);
  const cover = new Float32Array(sound.length);
  let near = 0;
  for (let at = first; at <= last; at += will(at)) {
    while (near < marks.length - 1 && Math.abs(marks[near + 1] - at) <= Math.abs(marks[near] - at)) near++;
    const mark = marks[near];
    const reach = Math.round(was(mark));
    const to = Math.round(at);
    for (let i = -reach; i <= reach; i++) {
      const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / reach);
      if (to + i < 0 || to + i >= sung.length) continue;
      sung[to + i] += w * (sound[mark + i] ?? 0);
      cover[to + i] += w;
    }
  }
  // The recording itself outside the syllable, one period of both at the edges.
  const out = sound.slice();
  const [enter, leave] = [was(first), was(last)];
  for (let i = first; i <= last; i++) {
    const part = Math.min(1, (i - first) / enter, (last - i) / leave);
    out[i] = sound[i] * (1 - part) + (sung[i] / Math.max(0.6, cover[i])) * part;
  }
  return { sound: out, line: goal.map((v, k) => ({ t: (a + k) / 100, x: k / (goal.length - 1), st: v, amp: amp[a + k] })) };
}

/** The take of one syllable, set after the recording it belongs to: a tone is
 *  high or low only against the rest of the voice. */
export function joinTake(before: Float32Array, take: Float32Array, span: Span, rate: number): { sound: Float32Array; span: Span } {
  const cut = take.slice(Math.max(0, Math.round((span[0] - 0.02) * rate)), Math.round((span[1] + 0.02) * rate));
  const loud = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
  const gain = loud(before) / loud(cut);
  const fade = Math.min(cut.length / 2, rate * 0.01);
  const start = before.length + Math.round(rate * 0.3);
  const sound = new Float32Array(start + cut.length + Math.round(rate * 0.3));
  sound.set(before);
  cut.forEach((v, i) => (sound[start + i] = v * gain * Math.min(1, i / fade, (cut.length - i) / fade)));
  return { sound, span: [start / rate, (start + cut.length) / rate] };
}
