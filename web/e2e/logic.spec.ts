import { DEMO_SENTENCES } from "../src/lib/demoData";
import { nextSentence, weakestTone } from "../src/lib/progress";
import { cutSyllable, onClip, scoreTones, warpToModel, type CharTime } from "../src/lib/toneScore";
import { SENTENCES } from "../src/data/sentences";
import { DICTIONARIES } from "../src/i18n";
import { RIGHT, say } from "./voice";
import { getInstantTutor } from "../src/lib/tutorFallback";
import { sentenceCells } from "../src/lib/tones";
import { expect, test } from "@playwright/test";
import { movementMatch } from "../src/lib/movementMatch";
import { buildVisemeTrack, jawOpenAt } from "../src/lib/pinyinToVisemes";
import { pitchContour } from "../src/lib/pitch";
import { comparePronunciation, mismatchPhoneme, toSyllables } from "../src/lib/pronunciation";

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

test("a wrong tone is found, a right one is left alone", () => {
  const text = "天来我去";
  const model = say(RIGHT);
  const chars = [...text].map((c, i): CharTime => [c, ...model.spans[i]]);
  const judge = (pitches: [number, number][], seconds?: number) => {
    const r = scoreTones(text, chars, model.sound, say(pitches, seconds).sound);
    return typeof r === "string" ? r : r.results.map((x) => `${x.verdict}${x.heard}`);
  };
  expect(judge(RIGHT)).toEqual(["good1", "good2", "good3", "good4"]);
  // A lower voice speaking more slowly says the same tones.
  expect(judge(RIGHT.map(([a, b]) => [a * 0.6, b * 0.6]), 0.4)).toEqual(["good1", "good2", "good3", "good4"]);
  expect(judge([RIGHT[0], RIGHT[1], RIGHT[2], [150, 235]])).toEqual(["good1", "good2", "good3", "off2"]);
  expect(judge([RIGHT[0], RIGHT[1], [245, 245], RIGHT[3]])).toEqual(["good1", "good2", "off1", "good4"]);

  // The line drawn for a judged syllable is the sound that was judged.
  const slow = say(RIGHT, 0.4);
  const report = scoreTones(text, chars, model.sound, slow.sound);
  if (typeof report === "string") throw new Error(report);
  const line = pitchContour(slow.sound);
  report.results.forEach((r, i) => {
    expect(Math.abs(r.you[0] - slow.spans[i][0])).toBeLessThan(0.06);
    expect(cutSyllable(line, r.you).length).toBeGreaterThan(20);
  });
  const over = warpToModel(line, report);
  const ink = onClip(pitchContour(model.sound), report);
  expect(Math.abs(over[0].x - ink[0].x)).toBeLessThan(0.05);
  expect(Math.abs(over[over.length - 1].x - ink[ink.length - 1].x)).toBeLessThan(0.05);

  // The service may count the silence around the sentence as part of a character.
  const wide = chars.map(([c, a, b], i): CharTime => [c, i ? a : 0, i < 3 ? b : b + 0.25]);
  const padded = scoreTones(text, wide, model.sound, model.sound);
  expect(typeof padded !== "string" && padded.results.map((r) => r.verdict)).toEqual(["good", "good", "good", "good"]);

  const none = new Float32Array(16_000);
  expect(scoreTones(text, chars, model.sound, none)).toBe("quiet");
  expect(scoreTones(text, null, model.sound, model.sound)).toBe("no_timing");
  expect(scoreTones(text, chars.slice(1), model.sound, model.sound)).toBe("no_timing");
  // A syllable the recogniser did not hear is not judged by its neighbour.
  const missing = scoreTones(text, chars, model.sound, model.sound, [true, true, true, false]);
  expect(typeof missing !== "string" && missing.results[3].verdict).toBe("unsure");
});

test("every built-in sentence can be shown and scored", () => {
  expect(new Set(SENTENCES.map((s) => s[2])).size).toBe(48);
  for (const s of DEMO_SENTENCES) {
    const syllables = toSyllables(s.hanzi);
    expect(syllables.length, s.hanzi).toBe([...s.hanzi].filter((c) => /\p{Script=Han}/u.test(c)).length);
    expect(syllables.every((x) => x.pinyin && x.tone >= 0 && x.tone <= 4), s.hanzi).toBe(true);
    expect(syllables.length, s.hanzi).toBeLessThanOrEqual(12);
  }
});

test("practice goes to the weak tone and does not repeat itself", () => {
  const tones = { 1: [1, 1, 1, 1, 1], 2: [0, 0, 1, 0, 0], 3: [1, 1, 1, 1], 4: [0, 0] };
  expect(weakestTone(tones)).toBe(2);
  expect(weakestTone({ 1: [], 2: [0, 0, 0], 3: [1, 1, 1, 1, 1], 4: [] })).toBeNull(); // too little to say
  const share = (hanzi: string) => {
    const t = toSyllables(hanzi).map((s) => s.spoken);
    return t.filter((x) => x === 2).length / t.length;
  };
  const here = DEMO_SENTENCES[0].id;
  const first = nextSentence(DEMO_SENTENCES, { tones, sentences: {} }, here, 2);
  const average = DEMO_SENTENCES.reduce((a, s) => a + share(s.hanzi), 0) / DEMO_SENTENCES.length;
  expect(share(first.hanzi)).toBeGreaterThan(average * 1.5);
  const second = nextSentence(DEMO_SENTENCES, { tones, sentences: { [first.hanzi]: { ok: 1, of: 2, at: 1 } } }, here, 2);
  expect(second.id).not.toBe(first.id);
  // Nothing known yet: simply the next one, and round to the start.
  const empty = { tones: { 1: [], 2: [], 3: [], 4: [] }, sentences: {} };
  expect(nextSentence(DEMO_SENTENCES, empty, here).id).toBe(DEMO_SENTENCES[1].id);
  expect(nextSentence(DEMO_SENTENCES, empty, DEMO_SENTENCES[47].id).id).toBe(here);
});

test("no interface text is empty or left in English", () => {
  const flat = (v: unknown, path = ""): [string, string][] =>
    typeof v === "string"
      ? [[path, v]]
      : v && typeof v === "object"
        ? Object.entries(v).flatMap(([k, x]) => flat(x, `${path}.${k}`))
        : [];
  const en = new Map(flat(DICTIONARIES.en));
  const shared = /provider\.huggingface|tips\.1\.1/; // a product name and "~30 cm"
  for (const language of ["uz", "ru"] as const) {
    const words = flat(DICTIONARIES[language]);
    expect(words.length).toBe(en.size);
    for (const [path, text] of words) {
      expect(text.trim(), path).not.toBe("");
      if (!shared.test(path)) expect(text, `${language}${path}`).not.toBe(en.get(path));
    }
  }
});
