import { toSyllables, type Syllable } from "@/lib/pronunciation";

/** Shapes on the five-level scale linguists use for Mandarin tones; level 5
 *  is y=8 and level 1 is y=52, in a 100×60 box. */
export type Shape = "high" | "rise" | "low" | "dip" | "fall" | "light2" | "light3" | "light4" | "light1";

export const SHAPE_PATH: Record<Shape, string> = {
  high: "M14 8 L86 8",
  rise: "M14 30 C40 28 64 20 86 8",
  low: "M14 41 C34 52 58 53 86 52",
  dip: "M14 41 C28 54 48 56 58 49 S78 28 86 19",
  fall: "M14 8 C42 12 66 32 86 52",
  light1: "M42 52 L58 52",
  light2: "M42 41 L58 41",
  light3: "M42 30 L58 30",
  light4: "M42 19 L58 19",
};

const BY_TONE: Shape[] = ["light3", "high", "rise", "dip", "fall"];
const AFTER: Shape[] = ["light3", "light2", "light3", "light4", "light1"];

export const toneShape = (tone: number): Shape => BY_TONE[tone] ?? "light3";

/** What each syllable does inside the sentence, which is not always its
 *  dictionary tone: a third tone rises before another third tone and stays
 *  low before the rest; a neutral tone takes its height from the one before. */
export function spokenShapes(s: Syllable[]): Shape[] {
  return s.map(({ tone }, i) => {
    if (tone === 0) return AFTER[s[i - 1]?.tone ?? 0];
    if (tone === 3 && s[i + 1]) return s[i + 1].tone === 3 ? "rise" : "low";
    return toneShape(tone);
  });
}

export interface Cell {
  char: string;
  /** Null for punctuation. */
  syllable: Syllable | null;
  shape: Shape | null;
  index: number;
}

export function sentenceCells(hanzi: string): Cell[] {
  const syllables = toSyllables(hanzi);
  const shapes = spokenShapes(syllables);
  let k = 0;
  return Array.from(hanzi)
    .filter((c) => c.trim())
    .map((char) =>
      /\p{Script=Han}/u.test(char) && syllables[k]
        ? { char, syllable: syllables[k], shape: shapes[k], index: k++ }
        : { char, syllable: null, shape: null, index: -1 }
    );
}
