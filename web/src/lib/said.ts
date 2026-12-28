import { clarity, hear, VOICE, type Grid } from "@/lib/hearing";
import { lineUp, loudness, widen, type Span } from "@/lib/lineUp";
import { sounds, tones, type Nets } from "@/lib/nets";
import { toSyllables } from "@/lib/pronunciation";
import { verdictOf, type Verdict } from "@/lib/toneScore";
import { SYLLABLES, unitsOf } from "@/lib/units";

/**
 * Listens to what is said in front of the camera: was there a voice, was it
 * this syllable, and which tone did it have. Every other syllable of Mandarin
 * competes with the one asked for. Sounds that lie close together, x and sh or
 * z and zh, are too alike for the network to be told apart, so a "good" here
 * means "this syllable, or one very close to it". See tools/train-tones/said.ts
 * for how often it is right.
 */
export interface SaidSyllable {
  sound: Verdict;
  /** Null when there is no tone to judge, or another syllable was said. */
  tone: Verdict | null;
  /** The tone it sounded most like, 0-4. */
  heard: number | null;
}

export type Said = "quiet" | SaidSyllable[];

/** Log chance per frame by which the best other syllable may win, in quick
 *  speech and in a drawn out syllable, where every frame repeats the last.
 *  The first was chosen on six learners, the second on slow single syllables of
 *  a native voice: "good" takes nine of ten syllables that all teachers
 *  hear as right, and "off" blames one of a hundred, as a teacher does. */
const SOUND_GOOD = [-1, -0.72];
const SOUND_OFF = [-2.7, -1.9];
/** Frames a syllable lasts in quick speech and when drawn out. */
const PACE = [30, 90];
/** Frames. The networks know the length syllables have in sentences; a drawn
 *  out one is squeezed to this before they hear it. */
const LONGEST = { sounds: 90, tones: 60 };
/** Frames of silence kept on either side. */
const REST = 30;

/** Log chance that one syllable, and maybe silence around it, was said. */
function chance(heard: Float32Array[], units: number[]): number {
  // The least frames a consonant and a vowel last, as in lib/lineUp.ts.
  const states = [0, ...units.flatMap((u, k) => Array<number>(k === units.length - 1 ? 4 : 2).fill(u)), 0];
  const stays = states.map((u, i) => u !== states[i + 1]);
  let best = states.map((u, i) => (i < 2 ? heard[0][u] : -Infinity));
  for (let t = 1; t < heard.length; t++) {
    const before = best;
    best = states.map((u, i) => Math.max(stays[i] ? before[i] : -Infinity, i ? before[i - 1] : -Infinity) + heard[t][u]);
  }
  return Math.max(best[best.length - 1], best[best.length - 2]);
}

function soundVerdict(heard: Float32Array[], units: number[], frames: number): Verdict {
  const asked = chance(heard, units);
  const behind = (asked - Math.max(...SYLLABLES.map((s) => chance(heard, s)))) / frames;
  const slow = Math.min(1, Math.max(0, (frames - PACE[0]) / (PACE[1] - PACE[0])));
  const limit = ([quick, drawn]: number[]) => quick + (drawn - quick) * slow;
  return behind >= limit(SOUND_GOOD) ? "good" : behind < limit(SOUND_OFF) ? "off" : "unsure";
}

/** Rows from `from` to `to` squeezed to `size`, with a little silence around. */
function squeeze({ cols, rows, v }: Grid, from: number, to: number, size: number): Grid {
  const first = Math.max(0, from - REST);
  const last = Math.min(rows, to + REST);
  const at = [
    ...Array.from({ length: from - first }, (_, i) => first + i),
    ...Array.from({ length: size }, (_, i) => from + Math.floor((i * (to - from)) / size)),
    ...Array.from({ length: last - to }, (_, i) => to + i),
  ];
  const out = new Float32Array(at.length * cols);
  at.forEach((row, i) => out.set(v.subarray(row * cols, (row + 1) * cols), i * cols));
  return { rows: at.length, cols, v: out };
}

/** What is asked for: its units, and the tones that count as right. */
export interface Asked {
  units: number[];
  tones: number[];
}

/** `index` is the syllable asked for; null is the whole sentence. */
export function listenTo(nets: Nets, hanzi: string, index: number | null, sound: Float32Array): Said {
  const all = toSyllables(hanzi);
  const said = index === null ? all : all.slice(index, index + 1);
  const asked = said.map((s) => {
    // Said alone, a third tone keeps its own shape even where the sentence bends it.
    const tones = index === null ? [s.spoken] : [...new Set([s.spoken, s.tone])];
    return { units: unitsOf(s) ?? [], tones: tones.filter((t) => t > 0) };
  });
  if (!asked.length || asked.some((a) => !a.units.length)) return "quiet";
  return judge(nets, asked, index !== null, sound);
}

export function judge(nets: Nets, asked: Asked[], alone: boolean, sound: Float32Array): Said {
  const { mel, melody } = hear(sound);
  if (mel.rows < asked.length * 6 || clarity(melody, 8) < VOICE) return "quiet";
  let heard = sounds(nets, mel);
  let spans = lineUp(heard, asked.map((a) => a.units));
  if (!spans) return "quiet";
  let line = melody;
  let frames = 0;
  if (alone) {
    const [a, b] = widen(spans, loudness(sound))[0].map((s) => Math.round(s * 100));
    const from = Math.min(a, REST);
    frames = Math.min(LONGEST.sounds, b - a);
    heard = sounds(nets, squeeze(mel, a, b, frames));
    const size = Math.min(LONGEST.tones, b - a);
    line = squeeze(melody, a, b, size);
    spans = [[from / 100, (from + size) / 100]];
  }
  const odds = tones(nets, line, spans);
  return spans.map(([a, b]: Span, i) => {
    const [from, to] = [Math.round(a * 100), Math.round(b * 100)];
    // Alone, the silence around it belongs to the comparison.
    const sound = soundVerdict(alone ? heard : heard.slice(from, to), asked[i].units, frames || to - from);
    if (sound === "off") return { sound, tone: null, heard: null };
    const verdicts = asked[i].tones.map((t) => verdictOf(odds[i], t));
    return {
      sound,
      tone: (["good", "unsure", "off"] as const).find((v) => verdicts.includes(v)) ?? null,
      heard: odds[i].indexOf(Math.max(...odds[i])),
    };
  });
}
