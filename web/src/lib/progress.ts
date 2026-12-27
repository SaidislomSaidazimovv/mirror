import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LibrarySentence } from "@/lib/demoData";
import { toSyllables, type Syllable } from "@/lib/pronunciation";
import { tally, type ToneResult } from "@/lib/toneScore";

/**
 * What the learner's measured tones say about what to practise next. Only
 * clear verdicts are counted, so a noisy recording cannot invent a weakness.
 * Kept in this browser, and in the learner's account if they sign in.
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
  /** ms epoch of each of those verdicts, so that two devices can be merged. */
  when: Record<number, number[]>;
  /** Everything measured up to here was deleted by the learner, on any device. */
  clearedAt: number;
  /** The account these results belong to; null until someone signs in. */
  owner: string | null;
  /** Last result per sentence, by its characters. */
  sentences: Record<string, SentenceScore>;
  /** Hard syllables by keyOf. */
  syllables: Record<string, HardSyllable>;
  /** Whether recordings of them may stay on this device. */
  keepVoice: boolean;
  setKeepVoice: (keep: boolean) => void;
  /** `misheard`: the syllable whose sound, not tone, was taken for another. */
  record: (hanzi: string, results: ToneResult[], misheard?: number, at?: number) => void;
  /** `everywhere`: also from the account, and so from the other devices. */
  clear: (everywhere: boolean) => void;
}

type Saved = Pick<Progress, "tones" | "sentences" | "syllables" | "keepVoice">;
/** The part an account keeps. */
export type Results = Pick<Progress, "tones" | "when" | "clearedAt" | "sentences" | "syllables">;

const TONES = [1, 2, 3, 4];
const none = () => ({ 1: [], 2: [], 3: [], 4: [] });
const EMPTY = { tones: none(), when: none(), sentences: {}, syllables: {}, keepVoice: false };

const DAYS_KEPT = 12;
const SYLLABLES_KEPT = 80;
const SENTENCES_KEPT = 500;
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

const lastOf = <T,>(list: T[]) => list[list.length - 1];

/** The first day and the latest ones. */
const trimDays = (list: HardSyllable["list"]) => [...list.slice(0, 1), ...list.slice(1).slice(1 - DAYS_KEPT)];

const trimSyllables = (all: Results["syllables"]) =>
  Object.fromEntries(
    Object.entries(all)
      .sort(([, a], [, b]) => lastOf(b.list).at - lastOf(a.list).at)
      .slice(0, SYLLABLES_KEPT)
  );

/** Anything can be in localStorage or arrive from a server; a bad entry must not break the app. */
export function clean(saved: unknown): Results {
  const s = (saved ?? {}) as Partial<Results>;
  const sentences = Object.fromEntries(
    Object.entries(s.sentences ?? {}).filter(([, v]) => [v?.ok, v?.of, v?.at].every((n) => typeof n === "number"))
  );
  const syllables = Object.fromEntries(
    Object.entries(s.syllables ?? {}).filter(
      ([, v]) =>
        typeof v?.char === "string" && typeof v.pinyin === "string" && typeof v.tone === "number" &&
        Array.isArray(v.list) && v.list.length > 0 && v.list.every((d) => typeof d?.at === "number" && typeof d.ok === "boolean")
    )
  );
  // Verdicts saved before they carried a time get that of the latest sentence.
  const latest = Math.max(0, ...Object.values(sentences).map((v) => v.at));
  const tones: Results["tones"] = none();
  const when: Results["when"] = none();
  for (const t of TONES) {
    const list = Array.isArray(s.tones?.[t]) ? s.tones[t] : [];
    const times = s.when?.[t];
    const dated = Array.isArray(times) && times.length === list.length && times.every((n) => typeof n === "number");
    const kept = list.map((v, i) => [v, dated ? times[i] : latest]).filter(([v]) => v === 0 || v === 1).slice(-KEEP);
    tones[t] = kept.map(([v]) => v);
    when[t] = kept.map(([, at]) => at);
  }
  return { tones, when, sentences, syllables, clearedAt: typeof s.clearedAt === "number" ? s.clearedAt : 0 };
}

/** Two devices' results as one. The order does not matter, and merging twice changes nothing. */
export function merge(a: Results, b: Results): Results {
  const clearedAt = Math.max(a.clearedAt, b.clearedAt);
  const floor = clearedAt || -1;
  const tones: Results["tones"] = none();
  const when: Results["when"] = none();
  for (const t of TONES) {
    // Verdicts of one recording share a time; the fuller copy of it is taken.
    const byTime = (r: Results) => {
      const groups = new Map<number, number[]>();
      r.when[t].forEach((at, i) => groups.set(at, [...(groups.get(at) ?? []), r.tones[t][i]]));
      return groups;
    };
    const [x, y] = [byTime(a), byTime(b)];
    const kept = [...new Set([...x.keys(), ...y.keys()])]
      .filter((at) => at > floor)
      .sort((m, n) => m - n)
      .flatMap((at) => {
        const [p, q] = [x.get(at) ?? [], y.get(at) ?? []];
        return (q.length > p.length ? q : p).map((v) => [v, at]);
      })
      .slice(-KEEP);
    tones[t] = kept.map(([v]) => v);
    when[t] = kept.map(([, at]) => at);
  }

  const sentences: Results["sentences"] = {};
  for (const [k, v] of [...Object.entries(a.sentences), ...Object.entries(b.sentences)])
    if (v.at > floor && !(sentences[k]?.at >= v.at)) sentences[k] = v;

  const syllables: Results["syllables"] = {};
  for (const key of new Set([...Object.keys(a.syllables), ...Object.keys(b.syllables)])) {
    const days = new Map<number, { at: number; ok: boolean }>();
    for (const d of [...(a.syllables[key]?.list ?? []), ...(b.syllables[key]?.list ?? [])])
      if (d.at > floor && !((days.get(dayOf(d.at))?.at ?? -1) >= d.at)) days.set(dayOf(d.at), d);
    const list = trimDays([...days.values()].sort((m, n) => m.at - n.at));
    if (list.length) syllables[key] = { ...(a.syllables[key] ?? b.syllables[key]), list };
  }

  const newest = Object.entries(sentences).sort(([, m], [, n]) => n.at - m.at).slice(0, SENTENCES_KEPT);
  return { tones, when, clearedAt, sentences: Object.fromEntries(newest), syllables: trimSyllables(syllables) };
}

export const resultsOf = ({ tones, when, clearedAt, sentences, syllables }: Results): Results => ({
  tones, when, clearedAt, sentences, syllables,
});

export const useProgress = create<Progress>()(
  persist(
    (set) => ({
      ...EMPTY,
      clearedAt: 0,
      owner: null,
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
            syllables[key] = { char, pinyin, tone: spoken, list: trimDays([...before, { at, ok }]) };
          });
          const tones = { ...s.tones };
          const when = { ...s.when };
          for (const { verdict, syllable } of results) {
            if (verdict !== "good" && verdict !== "off") continue;
            const t = syllable.spoken;
            tones[t] = [...tones[t], verdict === "good" ? 1 : 0].slice(-KEEP);
            when[t] = [...when[t], at].slice(-KEEP);
          }
          return { tones, when, syllables: trimSyllables(syllables), sentences: { ...s.sentences, [hanzi]: { ...tally(results), at } } };
        }),
      clear: (everywhere) => set({ ...EMPTY, ...(everywhere ? { clearedAt: Date.now() } : { clearedAt: 0, owner: null }) }),
    }),
    {
      name: "mirror-progress",
      version: 1,
      partialize: (s) => ({ ...resultsOf(s), keepVoice: s.keepVoice, owner: s.owner }),
      merge: (saved, current) => {
        const s = saved as Partial<Progress> | undefined;
        return { ...current, ...clean(s), keepVoice: s?.keepVoice === true, owner: typeof s?.owner === "string" ? s.owner : null };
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
