import type { Mismatch } from "@/lib/pronunciation";
import type { NoTones, ToneReport, ToneResult } from "@/lib/toneScore";

export interface Outcome {
  /** "measuring" and "unmeasured": the syllables matched, the tones are not
   *  known yet, or could not be measured. */
  kind: "off" | "unclear" | "right" | "measuring" | "unmeasured";
  /** What the recogniser heard differently, where the sound does not overrule it. */
  mismatch: Mismatch | null;
  /** The syllables the result is about when no mismatch is: off or unclear. */
  tones: ToneResult[];
  /** The syllable to work on first. */
  index?: number;
}

/**
 * One answer from two sources. Consonants and vowels come from the recogniser,
 * tones from the sound itself: the recogniser guesses the likeliest words, so
 * its idea of a tone only counts where the measurement does not settle it.
 */
export function outcomeOf(mismatch: Mismatch | null, tones: ToneReport | NoTones | null): Outcome {
  if (mismatch && mismatch.kind !== "tone") return { kind: "off", mismatch, tones: [], index: mismatch.index };
  if (!tones) return { kind: "measuring", mismatch: null, tones: [] };
  const results = typeof tones === "string" ? [] : tones.results;
  const measured = mismatch && results[mismatch.index]?.verdict;
  if (mismatch && measured !== "good" && measured !== "off") {
    return { kind: "off", mismatch, tones: [], index: mismatch.index };
  }
  if (typeof tones === "string") return { kind: "unmeasured", mismatch: null, tones: [] };
  for (const [kind, verdict] of [["off", "off"], ["unclear", "unsure"]] as const) {
    const found = results.filter((r) => r.verdict === verdict);
    if (found.length) return { kind, mismatch: null, tones: found, index: results.indexOf(found[0]) };
  }
  return { kind: "right", mismatch: null, tones: [] };
}
