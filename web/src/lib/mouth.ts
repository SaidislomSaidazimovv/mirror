import type { Syllable } from "@/lib/pronunciation";
import { UNITS, unitsOf } from "@/lib/units";

/**
 * The mouth seen from the side, for each sound of a syllable. Numbers are
 * places in the drawing of components/MouthView.tsx (400 × 340, facing left).
 * They show where the tongue goes as phonetics textbooks describe it; they are
 * a drawing, not a measurement of anyone's mouth.
 */
export interface Pose {
  /** The upper surface of the tongue, from the tip to the root. */
  tongue: [number, number][];
  /** How far the lower jaw has dropped. */
  jaw: number;
  /** Space between the lips; 0 is shut. */
  gap: number;
  /** 1: lips pushed forward into a circle. */
  round: number;
  /** 1: the soft palate hangs down and lets the air out through the nose. */
  nasal: number;
  /** The lower lip on the upper teeth. */
  bite: number;
}

export type Air = "none" | "hiss" | "puff" | "nose";

export interface MouthStep {
  /** As the syllable is spelled. */
  letters: string;
  /** Which advice belongs to it. */
  cue: string;
  pose: Pose;
  air: Air;
  /** Where the tongue or the lips touch or come closest. */
  touch: [number, number] | null;
}

const pose = (tongue: number[], jaw: number, gap: number, round = 0, extra: Partial<Pose> = {}): Pose => ({
  tongue: Array.from({ length: 7 }, (_, i): [number, number] => [tongue[2 * i], tongue[2 * i + 1]]),
  jaw,
  gap,
  round,
  nasal: 0,
  bite: 0,
  ...extra,
});

const FLAT = [138, 208, 158, 196, 186, 188, 216, 186, 246, 192, 272, 214, 286, 256];
const RIDGE = [137, 163, 154, 170, 182, 178, 214, 182, 246, 192, 272, 216, 286, 256];
const TEETH = [133, 188, 150, 176, 180, 176, 214, 182, 246, 192, 272, 216, 286, 256];
const CURLED = [163, 147, 176, 158, 198, 174, 222, 176, 248, 186, 272, 212, 286, 256];
const PALATE = [136, 206, 150, 172, 178, 146, 210, 138, 242, 160, 270, 204, 285, 254];
const VELUM = [152, 212, 168, 204, 192, 184, 220, 152, 247, 141, 274, 176, 288, 250];
const LOW = [142, 222, 162, 215, 188, 212, 216, 212, 244, 216, 268, 232, 284, 260];
const HIGH_FRONT = [136, 210, 154, 180, 182, 150, 212, 144, 242, 166, 270, 206, 285, 254];
const HIGH_BACK = [162, 216, 178, 206, 200, 188, 224, 162, 250, 151, 276, 184, 289, 250];
const MID_FRONT = [138, 214, 156, 192, 184, 170, 214, 168, 244, 182, 270, 212, 285, 256];
const MID_BACK = [154, 216, 172, 206, 196, 192, 222, 174, 248, 168, 274, 196, 288, 252];

/** Mouth closed, breathing through the nose. */
export const REST = pose(FLAT, 0, 0, 0, { nasal: 1 });

const at = {
  lips: [96, 182], teeth: [134, 184], ridge: [136, 160], behind: [163, 142], palate: [196, 134], velum: [249, 138],
} as const;

const SOUNDS: Record<string, [Pose, Air, keyof typeof at | null]> = {
  b: [pose(FLAT, 0, 0), "none", "lips"],
  p: [pose(FLAT, 0, 4), "puff", "lips"],
  m: [REST, "nose", "lips"],
  f: [pose(FLAT, 0, 4, 0, { bite: 1 }), "hiss", null],
  d: [pose(RIDGE, 0, 10), "none", "ridge"],
  t: [pose(RIDGE, 0, 10), "puff", "ridge"],
  n: [pose(RIDGE, 0, 10, 0, { nasal: 1 }), "nose", "ridge"],
  l: [pose(RIDGE, 3, 12), "none", "ridge"],
  g: [pose(VELUM, 3, 12), "none", "velum"],
  k: [pose(VELUM, 3, 12), "puff", "velum"],
  h: [pose(VELUM.map((v, i) => (i % 2 ? v + 6 : v)), 3, 12), "hiss", "velum"],
  j: [pose(PALATE, 0, 8), "none", "palate"],
  q: [pose(PALATE, 0, 8), "puff", "palate"],
  x: [pose(PALATE.map((v, i) => (i % 2 ? v + 5 : v)), 0, 8), "hiss", "palate"],
  zh: [pose(CURLED, 0, 9, 0.35), "none", "behind"],
  ch: [pose(CURLED, 0, 9, 0.35), "puff", "behind"],
  sh: [pose(CURLED.map((v, i) => (i % 2 ? v + 5 : v)), 0, 9, 0.35), "hiss", "behind"],
  r: [pose(CURLED.map((v, i) => (i % 2 ? v + 8 : v)), 1, 9, 0.35), "none", "behind"],
  z: [pose(TEETH, 0, 8), "none", "teeth"],
  c: [pose(TEETH, 0, 8), "puff", "teeth"],
  s: [pose(TEETH, 0, 8), "hiss", "teeth"],
  // Vowels. "E" is the e of ie and ei, "ə" the one of en.
  a: [pose(LOW, 22, 28), "none", null],
  o: [pose(MID_BACK, 10, 14, 0.8), "none", null],
  e: [pose(MID_BACK, 9, 17), "none", null],
  E: [pose(MID_FRONT, 9, 17), "none", null],
  ə: [pose(FLAT, 7, 15), "none", null],
  i: [pose(HIGH_FRONT, 1, 10), "none", null],
  u: [pose(HIGH_BACK, 3, 7, 1), "none", null],
  ü: [pose(HIGH_FRONT, 2, 7, 1), "none", null],
  "-n": [pose(RIDGE, 3, 11, 0, { nasal: 1 }), "nose", "ridge"],
  "-ng": [pose(VELUM, 8, 15, 0, { nasal: 1 }), "nose", "velum"],
  "-r": [pose(CURLED.map((v, i) => (i % 2 ? v + 16 : v)), 6, 14), "none", null],
  "ɨr": [pose(CURLED.map((v, i) => (i % 2 ? v + 8 : v)), 1, 9), "none", "behind"],
  "ɨz": [pose(TEETH, 0, 9), "none", "teeth"],
};

/** Vowels as the movements they are; "u:o" is a u that is spelled o. */
const MOVES: Record<string, string> = {
  er: "ə:e -r:r", ai: "a i", ei: "E:e i", ao: "a u:o", ou: "o u", an: "a -n:n", en: "ə:e -n:n", ang: "a -ng:ng",
  eng: "ə:e -ng:ng", ong: "u:o -ng:ng", ia: "i a", ie: "i E:e", iao: "i a u:o", iu: "i u", ian: "i E:a -n:n", in: "i -n:n",
  iang: "i a -ng:ng", ing: "i -ng:ng", iong: "ü:io -ng:ng", ua: "u a", uo: "u o", uai: "u a i", ui: "u i", uan: "u a -n:n",
  un: "u -n:n", uang: "u a -ng:ng", üe: "ü E:e", üan: "ü E:a -n:n", ün: "ü -n:n",
};

/** The sounds of a syllable in order; empty for one it cannot spell. */
export function mouthSteps(syllable: Syllable): MouthStep[] {
  const units = unitsOf(syllable)?.map((u) => UNITS[u]);
  if (!units) return [];
  const vowel = units[units.length - 1];
  const first = units.length > 1 ? units[0] : "";
  const moves = vowel === "ɨ" ? (/^(z|c|s)$/.test(first) ? "ɨz:i" : "ɨr:i") : (MOVES[vowel] ?? vowel);
  return [first, ...moves.split(" ")].filter(Boolean).map((move) => {
    const [cue, letters = cue] = move.split(":");
    const [p, air, touch] = SOUNDS[cue];
    return { cue, letters, pose: p, air, touch: touch && [...at[touch]] };
  });
}

/** Share of the syllable at which each step begins. */
export function stepStarts(steps: MouthStep[], { initial }: Syllable): number[] {
  const hasInitial = steps.length > 1 && /^[^yw]/.test(initial);
  const rest = hasInitial ? 0.65 / (steps.length - 1) : 1 / steps.length;
  return steps.map((_, i) => (hasInitial ? (i ? 0.35 + (i - 1) * rest : 0) : i * rest));
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export function mixPose(a: Pose, b: Pose, k: number): Pose {
  return {
    tongue: a.tongue.map(([x, y], i): [number, number] => [mix(x, b.tongue[i][0], k), mix(y, b.tongue[i][1], k)]),
    jaw: mix(a.jaw, b.jaw, k),
    gap: mix(a.gap, b.gap, k),
    round: mix(a.round, b.round, k),
    nasal: mix(a.nasal, b.nasal, k),
    bite: mix(a.bite, b.bite, k),
  };
}
