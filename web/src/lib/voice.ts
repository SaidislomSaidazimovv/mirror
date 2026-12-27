import type { Span } from "@/lib/lineUp";
import { pitchTrack, type PitchPoint } from "@/lib/pitch";

/**
 * The learner's own recording with one syllable sung in the right tone. No
 * voice service and no copy of the voice: the periods of the recorded voice
 * are set closer together or further apart (PSOLA), so the sounds, the speed
 * and everything around the syllable stay as they were said.
 */

/** Clear tones as a teacher says them: [share of the syllable, semitones from
 *  the middle of the voice]. */
const SHAPES: Record<number, [number, number][]> = {
  1: [[0, 3], [0.2, 3.5], [1, 3.5]],
  2: [[0, -1.5], [0.35, -2.5], [0.9, 3], [1, 3.5]],
  3: [[0, -1.5], [0.55, -6], [1, -5.5]],
  4: [[0, 4], [0.2, 4.5], [0.9, -4], [1, -4.5]],
};
/** Seconds of voice a tone needs to be heard; half of all native syllables in
 *  running speech (AISHELL-3) are at least about this long. */
const ROOM = [0, 0.17, 0.2, 0.18, 0.17];
const MOST_STRETCH = 1.7;
/** Shorter than this (in 10 ms) a syllable has no room for a melody. */
const SHORTEST = 7;
/** Voice that goes on for less than this (in 10 ms) past the end of a syllable
 *  before a silence is still that syllable. */
const TAIL = 9;
/** Where the voice runs on into a neighbour it slides (in 10 ms). */
const SLIDE = 6;

function shapeAt(tone: number, x: number): number {
  const points = SHAPES[tone];
  const k = Math.max(1, points.findIndex(([at]) => at >= x));
  const [[x0, y0], [x1, y1]] = [points[k - 1], points[k]];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** The moments at which the voice opens: one per period, found from the loudest
 *  one outwards by how well each period matches the one before it. */
function periods(x: Float32Array, from: number, to: number, periodAt: (i: number) => number): number[] {
  let top = from;
  for (let i = from; i < to; i++) if (Math.abs(x[i]) > Math.abs(x[top])) top = i;
  const walk = (way: 1 | -1) => {
    const found: number[] = [];
    for (let at = top; ; ) {
      const size = periodAt(at);
      const half = Math.round(size / 2);
      let best = -Infinity;
      let next = 0;
      for (let step = Math.round(size * 0.85); step <= size * 1.18; step++) {
        let same = 0;
        let energy = 1e-9;
        for (let i = -half; i <= half; i++) {
          const b = x[at + way * step + i] ?? 0;
          same += (x[at + i] ?? 0) * b;
          energy += b * b;
        }
        const fit = same / Math.sqrt(energy);
        if (fit > best) [best, next] = [fit, at + way * step];
      }
      if (next < from || next >= to) return found;
      found.push(next);
      at = next;
    }
  };
  return [...walk(-1).reverse(), top, ...walk(1)];
}

export interface Corrected {
  sound: Float32Array;
  /** The melody the syllable was given. */
  line: PitchPoint[];
  /** Where the syllable now lies; what follows it moved by the same time. */
  span: Span;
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
  const voiced = (i: number) => (st[i] ?? null) !== null;
  // The aligner may stop a little early: the last breath of the vowel must not
  // keep the old melody.
  let end = b;
  while (end - b < TAIL && voiced(end)) end++;
  if (!voiced(end)) b = end;
  let start = a;
  while (a - start < TAIL && voiced(start - 1)) start--;
  if (!voiced(start - 1)) a = start;
  // Where the voice runs on, the neighbours are touched only by a slide.
  let from = a;
  while (a - from < SLIDE && voiced(from - 1)) from--;
  let to = b;
  while (to - b < SLIDE && voiced(to)) to++;

  // The pitch as it was said, with short breaks bridged, and as it should be.
  const said = st.slice(from, to);
  for (let i = 0; i < said.length; i++) {
    if (said[i] !== null) continue;
    let j = i;
    while (said[j] === null) j++;
    const [p, q] = [said[i - 1]!, said[j]!];
    for (let k = i; k < j; k++) said[k] = p + ((q - p) * (k - i + 1)) / (j - i + 1);
  }
  const lift = (at: number, x: number) => shapeAt(tone, x) - said[at - from]!;
  const goal = said.map((v, k) => {
    const i = from + k;
    if (i < a) return v! + (lift(a, 0) * (i - from + 1)) / (a - from + 1);
    if (i >= b) return v! + (lift(b - 1, 1) * (to - i)) / (to - b + 1);
    return shapeAt(tone, (i - a) / (b - a - 1));
  });

  // In samples of `sound`: all that is sung again, and the syllable in it,
  // which is drawn out when it is too short for its tone.
  const at = (frame: number) => Math.round((frame / 100) * rate);
  const stretch = Math.max(1, Math.min(MOST_STRETCH, ROOM[tone] / ((b - a) / 100)));
  const more = Math.round((at(b) - at(a)) * (stretch - 1));
  const source = (i: number) => (i < at(a) ? i : i < at(b) + more ? at(a) + (i - at(a)) / stretch : i - more);
  const size = (line: (number | null)[]) => (i: number) => {
    const t = Math.max(0, Math.min(line.length - 1, (i / rate) * 100 - from));
    const k = Math.floor(t);
    const v = line[k]! + ((line[k + 1] ?? line[k])! - line[k]!) * (t - k);
    return rate / Math.max(60, Math.min(520, middle * 2 ** (v / 12)));
  };
  const [was, will] = [size(said), size(goal)];
  const marks = periods(sound, at(from), Math.min(sound.length, at(to)), was);
  if (marks.length < 5) return null;

  const [first, last] = [marks[0], marks[marks.length - 1] + more];
  const out = new Float32Array(sound.length + more);
  const sung = new Float32Array(out.length);
  const cover = new Float32Array(out.length);
  let near = 0;
  for (let now = first; now <= last; now += will(source(now))) {
    const here = source(now);
    while (near < marks.length - 1 && Math.abs(marks[near + 1] - here) <= Math.abs(marks[near] - here)) near++;
    const mark = marks[near];
    const reach = Math.round(was(mark));
    const centre = Math.round(now);
    for (let i = -reach; i <= reach; i++) {
      const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / reach);
      if (centre + i < 0 || centre + i >= sung.length) continue;
      sung[centre + i] += w * (sound[mark + i] ?? 0);
      cover[centre + i] += w;
    }
  }
  // The recording itself outside the syllable, one period of both at the edges.
  const [enter, leave] = [was(first), was(last - more)];
  for (let i = 0; i < out.length; i++) {
    const part = Math.max(0, Math.min(1, (i - first) / enter, (last - i) / leave));
    const own = part < 1 ? sound[i < (first + last) / 2 ? i : i - more] : 0;
    out[i] = own * (1 - part) + (part && (sung[i] / Math.max(0.6, cover[i])) * part);
  }
  const extra = more / rate;
  const line = goal.slice(a - from, b - from).map((v, k, all) => {
    const x = k / (all.length - 1);
    return { t: a / 100 + (x * (b - 1 - a) * stretch) / 100, x, st: v, amp: amp[a + k] };
  });
  return { sound: out, line, span: [Math.min(span[0], a / 100), Math.max(span[1], b / 100) + extra] };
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
