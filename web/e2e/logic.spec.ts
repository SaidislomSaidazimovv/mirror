import { getInstantTutor } from "../src/lib/tutorFallback";
import { sentenceCells } from "../src/lib/tones";
import { expect, test } from "@playwright/test";
import { movementMatch } from "../src/lib/movementMatch";
import { buildVisemeTrack, jawOpenAt } from "../src/lib/pinyinToVisemes";
import { pitchContour } from "../src/lib/pitch";
import { comparePronunciation, mismatchPhoneme } from "../src/lib/pronunciation";

const HERO = "我喜欢学中文";

test("comparison is by sound", () => {
  const cases: [string, string, string | null, string | null, number][] = [
    // target, heard, kind, phoneme, match %
    [HERO, "我喜欢学中文。", null, null, 100],
    ["他是老师", "她是老师", null, null, 100],
    [HERO, "我喜歡學中文。", null, null, 100], // traditional characters
    [HERO, "我喜歡雪中文", "tone", "tone 2", 83],
    [HERO, "我喜欢雪中文", "tone", "tone 2", 83],
    [HERO, "握喜欢学中文", "tone", "tone 3 rising", 83],
    [HERO, "我西欢学中文", "tone", "tone 3", 83],
    ["你好", "泥好", null, null, 100], // sounds the same before a third tone
    ["知道", "吃到", "initial", "ʈʂ", 50],
    ["绿色", "路色", "final", "y", 50],
    ["下雨", "下五", "syllable", null, 50],
    [HERO, "我喜欢中文", "missing", null, 83],
    [HERO, "我也喜欢学中文", null, null, 86],
    [HERO, "", "missing", null, 0],
    ["你好，我叫李明", "你好我叫李明", null, null, 100],
  ];
  for (const [target, heard, kind, phoneme, pct] of cases) {
    const { mismatch, matchPct } = comparePronunciation(target, heard);
    expect([heard, mismatch?.kind ?? null, mismatch && mismatchPhoneme(mismatch), matchPct]).toEqual([
      heard, kind, phoneme, pct,
    ]);
  }
  expect(comparePronunciation(HERO, "我喜欢中文").mismatch?.index).toBe(3);
});

function tone(from: number, to: number, seconds = 0.6): Float32Array {
  const n = Math.round(seconds * 16_000);
  let phase = 0;
  return Float32Array.from({ length: n }, (_, i) => {
    phase += (2 * Math.PI * (from + ((to - from) * i) / n)) / 16_000;
    return 0.3 * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.3 * Math.sin(3 * phase));
  });
}

test("pitch contour follows the voice", () => {
  const slope = (x: Float32Array) => {
    const p = pitchContour(x);
    return p[p.length - 1].st - p[0].st;
  };
  expect(slope(tone(150, 250))).toBeGreaterThan(7); // 8.8 semitones up
  expect(slope(tone(150, 250))).toBeLessThan(10);
  expect(slope(tone(300, 180))).toBeLessThan(-7);
  expect(Math.abs(slope(tone(220, 220)))).toBeLessThan(0.3);
  expect(pitchContour(new Float32Array(16_000))).toEqual([]);
  let seed = 1;
  const noise = Float32Array.from({ length: 16_000 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4);
  expect(pitchContour(noise)).toEqual([]);
});

test("movement score rewards following, not posing", () => {
  const track = buildVisemeTrack(HERO);
  const target = (t: number) => jawOpenAt(track, t);
  const samples = (open: (t: number) => number) =>
    Array.from({ length: 100 }, (_, i) => ({ t: 10 + i / 30, open: open(10 + i / 30) }));
  expect(movementMatch(samples((t) => 0.1 * target(t - 0.3)), target)).toBeGreaterThan(95);
  expect(movementMatch(samples(() => 0.08), target)).toBe(0);
  expect(movementMatch(samples((t) => 0.05 + 0.04 * Math.sin(t * 25)), target)).toBeLessThan(50);
});

test("tone shapes follow the sentence, not the dictionary", () => {
  const shapes = (s: string) => sentenceCells(s).map((c) => c.shape);
  // 我 rises before the third tone of 喜; 欢 is neutral after it.
  expect(shapes(HERO)).toEqual(["rise", "low", "light4", "rise", "high", "rise"]);
  // A comma keeps its place and does not shift the tones after it.
  expect(shapes("你好，我叫")).toEqual(["rise", "rise", null, "low", "fall"]);
});

test("a breathy patch does not break the pitch line", () => {
  let seed = 1;
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const x = tone(180, 240).map((v, i) => (i > 3500 && i < 6000 ? v * 0.5 + noise() * 0.25 : v));
  const p = pitchContour(x);
  const gap = Math.max(...p.slice(1).map((q, i) => q.x - p[i].x));
  expect(gap).toBeLessThan(0.05);
});

test("every tone has its own written advice in every language", () => {
  const tones = ["tone 1", "tone 2", "tone 3", "tone 3 rising", "tone 4", "neutral tone"];
  for (const language of ["uz", "ru", "en"] as const) {
    const said = tones.map((t) => getInstantTutor(t, language));
    expect(new Set(said.map((s) => s.explanation)).size).toBe(tones.length);
    expect(said.every((s) => s.source === "guide")).toBe(true);
  }
});
