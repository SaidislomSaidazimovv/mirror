import type { PitchTrack } from "@/lib/pitch";

/** Start and end of one syllable, in seconds. */
export type Span = readonly [number, number];

const POINTS = 8;

/** Pitch readings inside a span as [position 0..1, semitones]. */
function voiced(track: PitchTrack, [start, end]: Span): [number, number][] {
  const out: [number, number][] = [];
  // A reading covers 40 ms from its index, so its centre is 25 ms on.
  for (let i = Math.max(0, Math.round(start * 100 - 2)); i <= end * 100 - 2 && i < track.st.length; i++) {
    const st = track.st[i];
    if (st !== null) out.push([(i / 100 + 0.025 - start) / (end - start), st]);
  }
  return out;
}

function at(line: [number, number][], x: number): number {
  const next = line.findIndex(([p]) => p >= x);
  if (next < 0) return line[line.length - 1][1];
  if (next === 0) return line[0][1];
  const [[x0, y0], [x1, y1]] = [line[next - 1], line[next]];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}

/** Numbers that describe the melody of syllable `i`, or null when too little
 *  voice was heard to say anything. `tones` are the intended ones: a tone
 *  bends towards its neighbours, so the same tone looks different after
 *  another. */
export function toneFeatures(track: PitchTrack, spans: Span[], i: number, tones: number[]): number[] | null {
  const line = voiced(track, spans[i]);
  const length = spans[i][1] - spans[i][0];
  // A scrap of voice has no melody worth judging.
  if (line.length < 4 || length < 0.05 || line.length < length * 30) return null;
  const near = (k: number) => {
    const span = spans[k];
    if (!span) return null;
    const v = voiced(track, span);
    return v.length < 3 ? null : v.map(([, st]) => st);
  };
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const st = line.map(([, v]) => v);
  const shape = Array.from({ length: POINTS }, (_, k) => at(line, 0.12 + (0.83 * k) / (POINTS - 1)));
  const mid = mean(shape);
  const [before, after] = [near(i - 1), near(i + 1)];
  // The voice sinks over a sentence; local height is measured against that.
  const around: number[] = [];
  for (let k = Math.max(0, i - 3); k <= Math.min(spans.length - 1, i + 3); k++) around.push(...(near(k) ?? []));
  const local = around.length ? mean(around) : 0;
  const lengths = spans.map(([a, b]) => b - a).sort((a, b) => a - b);
  const oneHot = (t: number | undefined) => [0, 1, 2, 3, 4].map((x) => (x === t ? 1 : 0));
  return [
    ...shape.map((v) => v - mid),
    mid,
    mid - local,
    Math.max(...st) - Math.min(...st),
    line[0][1] - (before ? before[before.length - 1] : line[0][1]),
    after ? after[0] - line[line.length - 1][1] : 0,
    before ? mid - mean(before) : 0,
    after ? mid - mean(after) : 0,
    Math.log(length / lengths[Math.floor(lengths.length / 2)]),
    line.length / (length * 100),
    line[0][0],
    line[line.length - 1][0],
    ...oneHot(tones[i - 1]),
    ...oneHot(tones[i + 1]),
    i === 0 ? 1 : 0,
    i === spans.length - 1 ? 1 : 0,
  ];
}
