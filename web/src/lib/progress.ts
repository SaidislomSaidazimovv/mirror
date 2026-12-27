import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LibrarySentence } from "@/lib/demoData";
import { toSyllables, type Syllable } from "@/lib/pronunciation";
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

/** A syllable that has gone wrong at least once. */
export interface HardSyllable {
  char: string;
  pinyin: string;
  tone: number;
  /** One result a day, oldest first: the very first and the latest ones. */
  list: { at: number; ok: boolean }[];
}

interface Progress {
  /** Last verdicts for tones 1-4, oldest first; 1 = right. */
  tones: Record<number, number[]>;
  /** Last result per sentence, by its characters. */
  sentences: Record<string, SentenceScore>;
  /** Hard syllables by keyOf. */
  syllables: Record<string, HardSyllable>;
  /** Whether recordings of them may stay on this device. */
  keepVoice: boolean;
  setKeepVoice: (keep: boolean) => void;
  /** `misheard`: the syllable whose sound, not tone, was taken for another. */
  record: (hanzi: string, results: ToneResult[], misheard?: number, at?: number) => void;
  clear: () => void;
}

type Saved = Pick<Progress, "tones" | "sentences" | "syllables" | "keepVoice">;
const EMPTY: Saved = { tones: { 1: [], 2: [], 3: [], 4: [] }, sentences: {}, syllables: {}, keepVoice: false };

const DAYS_KEPT = 12;
const SYLLABLES_KEPT = 80;
/** Days until a syllable comes back, by the days in a row it was right. */
const PAUSE = [1, 1, 3, 7, 21];

/** The calendar day of a moment where the learner is, as a running number. */
export const dayOf = (at: number) => Math.floor((at - new Date(at).getTimezoneOffset() * 60_000) / 86_400_000);
export const keyOf = ({ char, pinyin, spoken }: Pick<Syllable, "char" | "pinyin" | "spoken">) => `${char} ${pinyin} ${spoken}`;

/** Days from now until the syllable should be said again; 0 or less is today. */
export function daysLeft({ list }: HardSyllable, now = Date.now()): number {
  const right = list.length - 1 - list.map((d) => d.ok).lastIndexOf(false);
  return dayOf(list[list.length - 1].at) + PAUSE[Math.min(right, PAUSE.length - 1)] - dayOf(now);
}

export const dueKeys = (syllables: Saved["syllables"], now = Date.now()) =>
  Object.keys(syllables).filter((k) => daysLeft(syllables[k], now) <= 0);

/** The sentence that brings back most of what is due today; the shorter one of equals. */
export function dueSentence<T extends { hanzi: string }>(all: T[], syllables: Saved["syllables"], now = Date.now()): T | null {
  const due = new Set(dueKeys(syllables, now));
  if (!due.size) return null;
  const count = (s: T) => new Set(toSyllables(s.hanzi).map(keyOf).filter((k) => due.has(k))).size - s.hanzi.length / 1000;
  const best = all.reduce((a, s) => (count(s) > count(a) ? s : a));
  return count(best) > 0 ? best : null;
}

export const useProgress = create<Progress>()(
  persist(
    (set) => ({
      ...EMPTY,
      setKeepVoice: (keepVoice) => set({ keepVoice }),
      record: (hanzi, results, misheard, at = Date.now()) =>
        set((s) => {
          const syllables = { ...s.syllables };
          results.forEach(({ verdict, syllable }, i) => {
            const ok = i === misheard || verdict === "off" ? false : verdict === "good" ? true : null;
            const key = keyOf(syllable);
            const known = syllables[key];
            if (ok === null || (ok && !known)) return;
            const before = (known?.list ?? []).filter((d) => dayOf(d.at) !== dayOf(at));
            const { char, pinyin, spoken } = syllable;
            syllables[key] = { char, pinyin, tone: spoken, list: [...before.slice(0, 1), ...before.slice(1).slice(2 - DAYS_KEPT), { at, ok }] };
          });
          const kept = Object.entries(syllables)
            .sort(([, a], [, b]) => b.list[b.list.length - 1].at - a.list[a.list.length - 1].at)
            .slice(0, SYLLABLES_KEPT);
          const tones = { ...s.tones };
          for (const { verdict, syllable } of results) {
            if (verdict !== "good" && verdict !== "off") continue;
            const t = syllable.spoken;
            tones[t] = [...tones[t], verdict === "good" ? 1 : 0].slice(-KEEP);
          }
          return { tones, syllables: Object.fromEntries(kept), sentences: { ...s.sentences, [hanzi]: { ...tally(results), at } } };
        }),
      clear: () => set(EMPTY),
    }),
    {
      name: "mirror-progress",
      version: 1,
      partialize: ({ tones, sentences, syllables, keepVoice }) => ({ tones, sentences, syllables, keepVoice }),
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
        const syllables = Object.fromEntries(
          Object.entries(s?.syllables ?? {}).filter(
            ([, v]) =>
              typeof v?.char === "string" && typeof v.pinyin === "string" && typeof v.tone === "number" &&
              Array.isArray(v.list) && v.list.length > 0 && v.list.every((d) => typeof d?.at === "number" && typeof d.ok === "boolean")
          )
        );
        return { ...current, tones, sentences, syllables, keepVoice: s?.keepVoice === true };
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
