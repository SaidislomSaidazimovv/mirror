import { Converter } from "opencc-js/t2cn";
import { pinyin } from "pinyin-pro";
import { stripPunctuation } from "@/lib/speechRecognition";

/** Recognisers sometimes answer in traditional characters, which pinyin-pro
 *  reads one by one: 歡 becomes huān where 欢 in 喜欢 is a light huan. */
const simplify = Converter({ from: "t", to: "cn" });

/**
 * Compares what the recogniser heard with the target by SOUND, not by
 * character: 他 and 她 are the same syllable, while 学 and 雪 differ only in
 * tone. Everything here is derived from pinyin; nothing is scripted.
 */
export type MismatchKind = "tone" | "initial" | "final" | "syllable" | "missing";

export interface Syllable {
  char: string;
  /** With tone mark, e.g. "xué". */
  pinyin: string;
  initial: string;
  final: string;
  /** 1-4, or 0 for the neutral tone. */
  tone: number;
  /** The tone as said in the sentence: a third tone rises before another. */
  spoken: number;
}

export interface Mismatch {
  /** Position in the target sentence, punctuation removed. */
  index: number;
  kind: MismatchKind;
  expected: Syllable;
  /** Null when the syllable was not heard at all. */
  heard: Syllable | null;
}

export function toSyllables(hanzi: string): Syllable[] {
  // Only hanzi, so every array below lines up with `chars`.
  const chars = Array.from(stripPunctuation(simplify(hanzi))).filter((c) => /\p{Script=Han}/u.test(c));
  const text = chars.join("");
  if (!text) return [];
  const read = (pattern: "pinyin" | "initial" | "final" | "num") =>
    pinyin(text, {
      pattern,
      type: "array",
      toneType: pattern === "pinyin" ? "symbol" : "none",
    }) as string[];
  const [full, initials, finals, tones] = [read("pinyin"), read("initial"), read("final"), read("num")];
  const tone = (i: number) => Number(tones[i] ?? 0);
  return chars.map((char, i) => {
    const initial = initials[i] ?? "";
    let final = finals[i] ?? "";
    // Pinyin spells ü as u after y: yu, yue, yuan, yun.
    if (initial === "y" && final.startsWith("u")) final = `ü${final.slice(1)}`;
    return { char, pinyin: full[i] ?? "", initial, final, tone: tone(i), spoken: tone(i) === 3 && tone(i + 1) === 3 ? 2 : tone(i) };
  });
}

const sameSound = (a: Syllable, b: Syllable) => a.initial === b.initial && a.final === b.final;
// The same character counts as a match even when a misheard neighbour changed
// its reading: 欢 is light in 喜欢, but not once 喜 is heard as 西.
const same = (a: Syllable, b: Syllable) =>
  a.char === b.char || (sameSound(a, b) && (a.tone === b.tone || a.spoken === b.spoken));

function kindOf(expected: Syllable, heard: Syllable): MismatchKind {
  if (sameSound(expected, heard)) return "tone";
  if (expected.final === heard.final) return "initial";
  if (expected.initial === heard.initial) return "final";
  return "syllable";
}

export interface Comparison {
  /** First place the attempt left the target; null when every syllable matched. */
  mismatch: Mismatch | null;
  /** Share of syllables that matched, 0-100. Extra syllables count against it. */
  matchPct: number;
}

/** Aligns by edit distance, so one dropped or extra syllable does not make
 *  everything after it look wrong. */
export function comparePronunciation(target: string, transcript: string): Comparison {
  const e = toSyllables(target);
  const h = toSyllables(transcript);
  if (e.length === 0) return { mismatch: null, matchPct: 0 };

  // A near miss is cheaper than an unrelated syllable, so 学 pairs with 雪.
  const cost = (a: Syllable, b: Syllable) =>
    same(a, b) ? 0 : kindOf(a, b) === "syllable" ? 1 : 0.6;
  const d = Array.from({ length: e.length + 1 }, (_, i) =>
    Array.from({ length: h.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= e.length; i++) {
    for (let j = 1; j <= h.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j - 1] + cost(e[i - 1], h[j - 1]),
        d[i - 1][j] + 1,
        d[i][j - 1] + 1
      );
    }
  }

  const paired: (Syllable | null)[] = new Array(e.length).fill(null);
  let i = e.length;
  let j = h.length;
  while (i > 0 && j > 0) {
    if (d[i][j] === d[i - 1][j - 1] + cost(e[i - 1], h[j - 1])) {
      paired[--i] = h[--j];
    } else if (d[i][j] === d[i - 1][j] + 1) i--;
    else j--;
  }

  const matched = e.filter((s, k) => paired[k] && same(s, paired[k]!)).length;
  const index = e.findIndex((s, k) => !paired[k] || !same(s, paired[k]!));
  const heard = index >= 0 ? paired[index] : null;
  return {
    mismatch:
      index < 0
        ? null
        : { index, kind: heard ? kindOf(e[index], heard) : "missing", expected: e[index], heard },
    matchPct: Math.round((matched / Math.max(e.length, h.length)) * 100),
  };
}

const INITIAL_IPA: Record<string, string> = {
  zh: "ʈʂ", ch: "ʈʂʰ", sh: "ʂ", r: "ɻ", j: "tɕ", q: "tɕʰ", x: "ɕ", z: "ts", c: "tsʰ", s: "s",
  b: "p", p: "pʰ", d: "t", t: "tʰ", g: "k", k: "kʰ", h: "x", m: "m", n: "n", f: "f", l: "l",
};

const risingThird = (s: Syllable) => s.tone === 3 && s.spoken === 2;

/** The sound to work on, as the tutor names it: IPA, or "tone 2". */
export function mismatchPhoneme(m: Mismatch): string | null {
  if (m.kind === "missing" || m.kind === "syllable") return null;
  if (m.kind === "tone" && risingThird(m.expected)) return "tone 3 rising";
  if (m.kind === "tone") return m.expected.tone ? `tone ${m.expected.tone}` : "neutral tone";
  if (m.kind === "initial") return INITIAL_IPA[m.expected.initial] ?? (m.expected.initial || null);
  if (m.expected.final.startsWith("ü")) return "y";
  return /ng$/.test(m.expected.final) && !/ng$/.test(m.heard?.final ?? "") ? "ŋ" : m.expected.final;
}

const TONE_SHAPE = ["is short and light", "stays high and level", "rises", "dips low", "falls sharply"];

const INITIAL_CUE: Record<string, string> = {
  zh: "Curl the tongue tip up behind the gum ridge; no puff of air.",
  ch: "Curl the tongue tip up behind the gum ridge and add a strong puff of air.",
  sh: "Curl the tongue tip up behind the gum ridge and let the air hiss.",
  r: "Same place as sh, but with the voice on. Do not roll it.",
  j: "Tongue tip down behind the lower teeth, lips spread; no puff of air.",
  q: "Like j, with a strong puff of air.",
  x: "Tongue tip down behind the lower teeth, lips spread, air hissing.",
  z: "Tongue tip at the teeth, like a short ts with no puff of air.",
  c: "Like ts with a strong puff of air.",
  b: "Lips closed, no puff of air.",
  p: "Lips closed, then a strong puff of air.",
  d: "No puff of air.",
  t: "Add a strong puff of air.",
  g: "No puff of air.",
  k: "Add a strong puff of air.",
  h: "Friction at the back of the mouth.",
};

/** One plain sentence on what differed and one on what to do about it. */
export function describeMismatch(m: Mismatch): { detail: string; from: string; to: string } | null {
  const { expected: e, heard: h, kind } = m;
  if (!h) return null;
  if (kind === "tone") {
    const name = e.tone ? `Tone ${e.tone}` : "The neutral tone";
    const should = risingThird(e) ? "rises before another third tone" : TONE_SHAPE[e.tone];
    return {
      detail: `Right sounds, wrong tone. ${name} ${should}; the one heard ${TONE_SHAPE[h.spoken]}.`,
      from: e.pinyin,
      to: h.pinyin,
    };
  }
  if (kind === "initial") {
    return {
      detail: `The first consonant differs. ${INITIAL_CUE[e.initial] ?? ""}`.trim(),
      from: e.initial || "no consonant",
      to: h.initial || "no consonant",
    };
  }
  if (kind === "final") {
    const cue = e.final.startsWith("ü")
      ? "Hold the tongue as for i, then round the lips tightly."
      : /ng$/.test(e.final)
        ? "End with the back of the tongue raised, not the tip."
        : "";
    return { detail: `The vowel part differs. ${cue}`.trim(), from: e.final, to: h.final };
  }
  return { detail: "A different syllable was heard. Slow down and say it again.", from: e.pinyin, to: h.pinyin };
}
