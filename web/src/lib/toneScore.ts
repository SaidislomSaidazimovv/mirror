import model from "@/data/toneModel";
import { align } from "@/lib/align";
import { decodeMono, pitchTrack, type PitchPoint, type PitchTrack } from "@/lib/pitch";
import { toSyllables, type Syllable } from "@/lib/pronunciation";
import { toneFeatures, type Span } from "@/lib/toneFeatures";

/**
 * Scores the tone of every syllable from pitch alone. The model voice comes
 * with the time of each character; the learner's recording is lined up with
 * it, cut into syllables, and each one goes through a small classifier.
 *
 * The classifier (data/toneModel.ts, built by tools/train-tones) learned from
 * native speakers in THCHS-30. For ten speakers it had never heard, a correct
 * tone was called wrong 3% of the time and a wrong one was called good 9% of
 * the time. In between it says it cannot tell.
 */
export type Verdict = "good" | "unsure" | "off";

export interface ToneResult {
  syllable: Syllable;
  /** Null for neutral tones, which have no melody of their own to judge. */
  verdict: Verdict | null;
  /** The tone it sounded most like, 0-4; null when it could not be measured. */
  heard: number | null;
  /** Where the syllable lies in each recording, in seconds. */
  you: Span;
  model: Span;
}

export type NoTones = "no_timing" | "mismatch" | "quiet" | "no_model";

export interface ToneReport {
  results: ToneResult[];
  /** Learner time for a model time, both in seconds. */
  toYou: (modelSec: number) => number;
  /** Length of both recordings, in seconds. */
  seconds: { you: number; model: number };
}

/** [character, start, end] as the voice service returns them. */
export type CharTime = [string, number, number];

const GOOD = 0.35;
/** Below this the tone is called wrong. When the model voice does not show the
 *  tone clearly itself, the learner is only faulted for something far off. */
const OFF = 0.08;
const OFF_UNCLEAR = 0.02;
const MODEL_CLEAR = 0.5;
/** Same sentence, different speakers: under 5.6 in 99% of THCHS-30 pairs. */
const MAX_COST = 5.7;

/** Chance of each tone 0-4. */
export function toneOdds(x: number[]): number[] {
  const z = x.map((v, i) => (v - model.mean[i]) / model.scale[i]);
  const layer = (w: number[][], bias: number[], input: number[]) =>
    w.map((row, i) => row.reduce((s, v, k) => s + v * input[k], bias[i]));
  const hidden = layer(model.hidden, model.hiddenBias, z).map((v) => Math.max(0, v));
  const out = layer(model.out, model.outBias, hidden);
  const top = Math.max(...out);
  const e = out.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

/** The voice service gives pauses to the character next to them. */
function withoutSilence([start, end]: Span, { amp }: PitchTrack): Span {
  const loud = (sec: number) => (amp[Math.round(sec * 100 - 2)] ?? 0) > 0.05;
  let [a, b] = [start, end];
  while (b - a > 0.08 && !loud(a)) a += 0.01;
  while (b - a > 0.08 && !loud(b)) b -= 0.01;
  return [a, b];
}

export function scoreTones(
  hanzi: string,
  chars: CharTime[] | null | undefined,
  modelSound: Float32Array,
  yourSound: Float32Array,
  /** False where the recogniser heard nothing: its slice is a neighbour's. */
  present: boolean[] = []
): ToneReport | NoTones {
  const syllables = toSyllables(hanzi);
  let spans = (chars ?? [])
    .filter(([c]) => /\p{Script=Han}/u.test(c))
    .map(([, start, end]): Span => [start, end]);
  if (spans.length === 0 || spans.length !== syllables.length || spans.some(([a, b]) => !(b > a))) return "no_timing";

  const yourTrack = pitchTrack(yourSound);
  if (yourTrack.st.length === 0) return "quiet";
  const line = align(modelSound, yourSound);
  if (!line) return "quiet";
  if (line.cost > MAX_COST) return "mismatch";

  const modelTrack = pitchTrack(modelSound);
  spans = spans.map((span) => withoutSilence(span, modelTrack));
  const yourSpans = spans.map(([a, b]): Span => [line.map(a), line.map(b)]);
  const tones = syllables.map((s) => s.spoken);
  const results = syllables.map((syllable, i): ToneResult => {
    const x = present[i] === false ? null : toneFeatures(yourTrack, yourSpans, i, tones);
    const odds = x && toneOdds(x);
    const own = toneFeatures(modelTrack, spans, i, tones);
    const clear = own !== null && toneOdds(own)[tones[i]] > MODEL_CLEAR;
    const p = odds?.[tones[i]] ?? 0;
    return {
      syllable,
      heard: odds && odds.indexOf(Math.max(...odds)),
      verdict: tones[i] === 0 ? null : !odds ? "unsure" : p >= GOOD ? "good" : p < (clear ? OFF : OFF_UNCLEAR) ? "off" : "unsure",
      you: yourSpans[i],
      model: spans[i],
    };
  });
  return { results, toYou: line.map, seconds: { you: yourSound.length / 16_000, model: modelSound.length / 16_000 } };
}

export async function measureTones(
  hanzi: string,
  chars: CharTime[] | null | undefined,
  modelUrl: string,
  yourUrl: string,
  present: boolean[]
): Promise<ToneReport | NoTones> {
  const [a, b] = await Promise.all([decodeMono(modelUrl), decodeMono(yourUrl)]);
  return scoreTones(hanzi, chars, a, b, present);
}

/** Judged syllables and how many of them were good. "Unsure" counts in neither. */
export function tally(results: ToneResult[]): { ok: number; of: number } {
  const judged = results.filter((r) => r.verdict === "good" || r.verdict === "off");
  return { ok: judged.filter((r) => r.verdict === "good").length, of: judged.length };
}

/** The model's line on the full length of its clip. */
export const onClip = (points: PitchPoint[], { seconds }: ToneReport): PitchPoint[] =>
  points.map((p) => ({ ...p, x: p.t / seconds.model }));

/** One syllable cut out of a recording's line, 0..1 from its start to its end. */
export const cutSyllable = (points: PitchPoint[], [from, to]: Span): PitchPoint[] =>
  points.map((p) => ({ ...p, x: (p.t - from) / (to - from) })).filter((p) => p.x >= 0 && p.x <= 1);

/** The learner's line laid over the model's, syllable on syllable. */
export function warpToModel(points: PitchPoint[], { toYou, seconds }: ToneReport): PitchPoint[] {
  const STEP = 0.01;
  const table = Array.from({ length: Math.ceil(seconds.model / STEP) + 1 }, (_, i) => toYou(i * STEP));
  let k = 0;
  const out: PitchPoint[] = [];
  for (const p of points) {
    const at = p.t;
    // What was said before or after the sentence has no place under it.
    if (at < table[0] || at > table[table.length - 1]) continue;
    while (k < table.length - 2 && table[k + 1] < at) k++;
    const width = table[k + 1] - table[k];
    out.push({ ...p, x: Math.min(1, ((k + (width > 0 ? (at - table[k]) / width : 0)) * STEP) / seconds.model) });
  }
  return out;
}
