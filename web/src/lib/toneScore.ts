import { clarity, hear, VOICE } from "@/lib/hearing";
import { lineUp, type Span } from "@/lib/lineUp";
import { sounds, tones, type Nets } from "@/lib/nets";
import type { PitchPoint } from "@/lib/pitch";
import { toSyllables, type Syllable } from "@/lib/pronunciation";
import { unitsOf } from "@/lib/units";

/**
 * Scores the tone of every syllable from the sound itself. One small network
 * finds where each syllable is, a second one hears its melody. Both learned
 * from native speakers under noise, echo, distance and shouting; see
 * tools/train-tones for how well they do on people they never heard. Where
 * the sound does not settle it, the answer is "unsure".
 */
export type Verdict = "good" | "unsure" | "off";

export interface ToneResult {
  syllable: Syllable;
  /** Null for neutral tones, which have no melody of their own to judge. */
  verdict: Verdict | null;
  /** The tone it sounded most like, 0-4; null when it was not heard. */
  heard: number | null;
  /** Where the syllable lies in each recording, in seconds. */
  you: Span;
  model: Span | null;
}

/** Offline: the networks themselves could not be fetched. */
export type NoTones = "mismatch" | "quiet" | "offline";

export interface ToneReport {
  results: ToneResult[];
  /** The model recording's length and matching moments as [model, you] in
   *  seconds; null when there is no model recording. */
  model: { seconds: number; edges: Span[] } | null;
}

const GOOD = 0.2;
/** Below this a tone (light, 1-4) is called wrong. Fourth tones are the most
 *  common, so the networks doubt them less. */
const OFF = [0, 0.05, 0.04, 0.035, 0.065];
/** Seconds. A sentence that was not said to its end still gets all its
 *  syllables lined up, the missing ones squeezed to the least there is. */
const SQUEEZED = 0.065;

/** Syllables of a known sentence in a recording. */
export function locate(nets: Nets, sound: Float32Array, units: number[][]) {
  const { mel, melody } = hear(sound);
  if (mel.rows < units.length * 6 || clarity(melody) < VOICE) return null;
  const spans = lineUp(sounds(nets, mel), units);
  return spans && { spans, melody };
}

export function scoreTones(
  nets: Nets,
  hanzi: string,
  yourSound: Float32Array,
  modelSound: Float32Array | null,
  /** False where the recogniser heard nothing: its slice is a neighbour's. */
  present: boolean[] = []
): ToneReport | NoTones {
  const syllables = toSyllables(hanzi);
  const units = syllables.map(unitsOf);
  if (!units.length || !units.every((u) => u !== null)) return "mismatch";

  const you = locate(nets, yourSound, units);
  if (!you) return "quiet";
  const model = modelSound && locate(nets, modelSound, units);
  const odds = tones(nets, you.melody, you.spans);
  let said = you.spans.length;
  while (said && you.spans[said - 1][1] - you.spans[said - 1][0] < SQUEEZED) said--;
  if (said && you.spans[said - 1][1] > yourSound.length / 16_000 - 0.03) said--; // cut in the middle
  return {
    results: syllables.map((syllable, i) => {
      const p = odds[i][syllable.spoken];
      const missing = present[i] === false || i >= said;
      return {
        syllable,
        heard: missing ? null : odds[i].indexOf(Math.max(...odds[i])),
        verdict: syllable.spoken === 0 ? null : missing ? "unsure" : p >= GOOD ? "good" : p < OFF[syllable.spoken] ? "off" : "unsure",
        you: you.spans[i],
        model: model ? model.spans[i] : null,
      };
    }),
    model: model && {
      seconds: modelSound.length / 16_000,
      edges: model.spans.flatMap(([a, b], i): Span[] => [[a, you.spans[i][0]], [b, you.spans[i][1]]]),
    },
  };
}

/** Judged syllables and how many of them were good. "Unsure" counts in neither. */
export function tally(results: ToneResult[]): { ok: number; of: number } {
  const judged = results.filter((r) => r.verdict === "good" || r.verdict === "off");
  return { ok: judged.filter((r) => r.verdict === "good").length, of: judged.length };
}

/** The model's line on the full length of its clip. */
export const onClip = (points: PitchPoint[], { model }: ToneReport): PitchPoint[] =>
  model ? points.map((p) => ({ ...p, x: p.t / model.seconds })) : points;

/** One syllable cut out of a recording's line, 0..1 from its start to its end. */
export const cutSyllable = (points: PitchPoint[], span: Span | null): PitchPoint[] =>
  span ? points.map((p) => ({ ...p, x: (p.t - span[0]) / (span[1] - span[0]) })).filter((p) => p.x >= 0 && p.x <= 1) : [];

/** The learner's line laid over the model's, syllable on syllable. What was
 *  said before or after the sentence has no place there. */
export function warpToModel(points: PitchPoint[], { model }: ToneReport): PitchPoint[] {
  if (!model) return points;
  const { edges, seconds } = model;
  let k = 0;
  return points.flatMap((p) => {
    while (k < edges.length - 2 && p.t > edges[k + 1][1]) k++;
    const [[m0, y0], [m1, y1]] = [edges[k], edges[k + 1]];
    if (p.t < y0 || p.t > y1) return [];
    return [{ ...p, x: (y1 > y0 ? m0 + ((m1 - m0) * (p.t - y0)) / (y1 - y0) : m0) / seconds }];
  });
}
