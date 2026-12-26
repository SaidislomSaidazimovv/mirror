import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LibrarySentence } from "@/lib/demoData";
import { toSyllables } from "@/lib/pronunciation";
import { tally, type ToneResult } from "@/lib/toneScore";

/**
 * What the learner's measured tones say about what to practise next. Only
 * clear verdicts are counted, so a noisy recording cannot invent a weakness.
 * Kept in this browser; nothing here is sent anywhere.
 */
const KEEP = 20;
const ENOUGH = 4;

export interface SentenceScore {
  ok: number;
  of: number;
  /** ms epoch */
  at: number;
}

interface Progress {
  /** Last verdicts for tones 1-4, oldest first; 1 = right. */
  tones: Record<number, number[]>;
  /** Last result per sentence, by its characters. */
  sentences: Record<string, SentenceScore>;
  record: (hanzi: string, results: ToneResult[], at?: number) => void;
  clear: () => void;
}

type Saved = Pick<Progress, "tones" | "sentences">;
const EMPTY: Saved = { tones: { 1: [], 2: [], 3: [], 4: [] }, sentences: {} };

export const useProgress = create<Progress>()(
  persist(
    (set) => ({
      ...EMPTY,
      record: (hanzi, results, at = Date.now()) =>
        set((s) => {
          const tones = { ...s.tones };
          for (const { verdict, syllable } of results) {
            if (verdict !== "good" && verdict !== "off") continue;
            const t = syllable.spoken;
            tones[t] = [...tones[t], verdict === "good" ? 1 : 0].slice(-KEEP);
          }
          return { tones, sentences: { ...s.sentences, [hanzi]: { ...tally(results), at } } };
        }),
      clear: () => set(EMPTY),
    }),
    {
      name: "mirror-progress",
      version: 1,
      partialize: ({ tones, sentences }) => ({ tones, sentences }),
      // Anything can be in localStorage; a bad entry must not break the app.
      merge: (saved, current) => {
        const s = saved as Partial<Saved> | undefined;
        const tones = Object.fromEntries(
          [1, 2, 3, 4].map((t) => {
            const list = s?.tones?.[t];
            return [t, Array.isArray(list) ? list.filter((v) => v === 0 || v === 1).slice(-KEEP) : []];
          })
        );
        const sentences = Object.fromEntries(
          Object.entries(s?.sentences ?? {}).filter(([, v]) =>
            [v?.ok, v?.of, v?.at].every((n) => typeof n === "number")
          )
        );
        return { ...current, tones, sentences };
      },
    }
  )
);

/** Share right, pulled towards the middle while there is little to go on. */
const rate = (list: number[]) => (list.reduce((a, b) => a + b, 0) + 1.5) / (list.length + 2);

/** The tone that goes wrong most, once there is enough to say so. */
export function weakestTone(tones: Saved["tones"]): number | null {
  const weak = [1, 2, 3, 4]
    .filter((t) => tones[t].length >= ENOUGH && rate(tones[t]) < 0.8)
    .sort((a, b) => rate(tones[a]) - rate(tones[b]));
  return weak[0] ?? null;
}

/** The sentence that gives weak tones the most practice, easier ones first,
 *  without repeating what was just done. `focus` asks for one tone only. */
export function nextSentence(
  all: LibrarySentence[],
  { tones, sentences }: Saved,
  currentId: string,
  focus?: number
): LibrarySentence {
  const recent = Object.entries(sentences)
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, 8)
    .map(([hanzi]) => hanzi);
  const at = all.findIndex((s) => s.id === currentId);
  // Starting after the current one keeps the order of the list on a tie.
  const pool = [...all.slice(at + 1), ...all.slice(0, Math.max(0, at))];
  const fresh = pool.filter((s) => !recent.includes(s.hanzi));
  const list = fresh.length ? fresh : pool;
  if (!focus && weakestTone(tones) === null) return list[0];
  const need = (t: number) => (focus ? Number(t === focus) : t ? 1 - rate(tones[t]) : 0);
  const value = (s: LibrarySentence) => {
    const spoken = toSyllables(s.hanzi).map((x) => x.spoken);
    return spoken.reduce((a, t) => a + need(t), 0) / spoken.length - 0.06 * (s.level - 1);
  };
  return list.reduce((best, s) => (value(s) > value(best) + 1e-9 ? s : best));
}
