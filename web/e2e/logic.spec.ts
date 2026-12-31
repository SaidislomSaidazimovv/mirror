import { readFileSync } from "node:fs";
import { DEMO_SENTENCES } from "../src/lib/demoData";
import { clean, daysLeft, dueKeys, dueSentence, keyOf, merge, nextSentence, useProgress, weakestTone } from "../src/lib/progress";
import { hear } from "../src/lib/hearing";
import { readNets } from "../src/lib/nets";
import { outcomeOf } from "../src/lib/outcome";
import { cutSyllable, onClip, scoreTake, scoreTones, warpToModel, type ToneReport, type Verdict } from "../src/lib/toneScore";
import { correctTone } from "../src/lib/voice";
import voiceLine from "../../tools/landing-film/voice-line.json" with { type: "json" };
import { SYLLABLES, UNITS, unitsOf } from "../src/lib/units";
import { SENTENCES } from "../src/data/sentences";
import { DICTIONARIES } from "../src/i18n";
import { getInstantTutor } from "../src/lib/tutorFallback";
import { sentenceCells } from "../src/lib/tones";
import { expect, test } from "@playwright/test";
import { mouthMoved, movementMatch } from "../src/lib/movementMatch";
import { listenTo } from "../src/lib/said";
import { Utterances } from "../src/lib/utterances";
import { mouthSteps, stepStarts } from "../src/lib/mouth";
import { buildVisemeTrack, jawOpenAt, syllableTrack } from "../src/lib/pinyinToVisemes";
import { pitchContour, pitchTrack } from "../src/lib/pitch";
import { loudness, widen, type Span } from "../src/lib/lineUp";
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

// 下雨时节大家 (tones 4 3 2 2 4 1) read by two people from THCHS-30.
const SAID = "下雨时节大家";
const MEANT = "下雨时节达家";
const file = readFileSync("public/models/ear.bin");
const nets = readNets(new Uint8Array(file).buffer);
const voice = (name: string) => {
  const b = readFileSync(`e2e/voices/${name}.wav`);
  return Float32Array.from({ length: (b.length - 44) >> 1 }, (_, i) => b.readInt16LE(44 + i * 2) / 32768);
};
const learner = voice("learner");
const model = voice("model");
const hiss = (x: Float32Array, level: number) => {
  let seed = 1;
  return x.map((v) => v + ((seed = (seed * 48271) % 2147483647) / 2147483647 - 0.5) * level);
};

test("the first page shows what Mirror really measures", () => {
  const read = (name: string) => {
    const b = readFileSync(`public/demo/tone/${name}.wav`);
    return Float32Array.from({ length: (b.length - 44) >> 1 }, (_, i) => b.readInt16LE(44 + i * 2) / 32768);
  };
  for (const [name, heard, verdict] of [["wrong", 2, "off"], ["right", 4, "good"]] as const) {
    const sound = read(name);
    const r = scoreTones(nets, SAID, sound, null);
    if (typeof r === "string") throw new Error(r);
    expect(r.results.map((x) => x.verdict)).toEqual(r.results.map((_, i) => (i === 4 ? verdict : "good")));
    expect(r.results[4].heard).toBe(heard);
    // The drawing is this very recording.
    const drawn = voiceLine[name];
    const line = pitchContour(sound);
    expect(drawn.line).toHaveLength(line.length);
    line.forEach((p, i) => [p.t, p.st, p.amp].forEach((v, k) => expect(drawn.line[i][k]).toBeCloseTo(v, 1)));
    r.results.forEach((x, i) => x.you.forEach((t, k) => expect(drawn.spans[i][k]).toBeCloseTo(t, 2)));
  }
  // The four words are heard as the tones they stand for.
  const spans = voiceLine.right.spans as Span[];
  ["搭", "达", "打", "大"].forEach((char, i) => {
    const take = new Float32Array(48_000);
    take.set(read(`da${i + 1}`), 16_000);
    expect(scoreTake(nets, `下雨时节${char}家`, 4, spans, read("right"), take)).toMatchObject({ verdict: "good", heard: i + 1 });
  });
});

test("a wrong tone is found in a real voice, right ones are left alone", () => {
  const judge = (text: string, sound = learner) => {
    const r = scoreTones(nets, text, sound, null);
    return typeof r === "string" ? r : r.results.map((x) => `${x.verdict}${x.heard}`).join(" ");
  };
  const right = "good4 good3 good2 good2 good4 good1";
  expect(judge(SAID)).toBe(right);
  // The same recording, had another tone been meant: 鱼 yú, 达 dá, 假 jiǎ.
  expect(judge("下鱼时节大家")).toBe("good4 off3 good2 good2 good4 good1");
  expect(judge("下雨时节达家")).toBe("good4 good3 good2 good2 off4 good1");
  expect(judge("下雨时节大假")).toBe("good4 good3 good2 good2 good4 off1");

  // Whispering distance, shouting into the microphone, and a noisy room.
  expect(judge(SAID, learner.map((v) => Math.round(v * 300) / 32768))).toBe(right);
  expect(judge(SAID, learner.map((v) => Math.max(-0.1, Math.min(0.1, v))))).toBe(right);
  const noisy = judge(SAID, hiss(learner, 0.08));
  expect(noisy).not.toContain("off");
  expect(noisy.match(/good/g)!.length).toBeGreaterThanOrEqual(5);

  // Broken off early: what was not said is not called wrong.
  expect(judge(SAID, learner.slice(0, 1.4 * 16_000))).toBe("good4 good3 good2 good2 unsurenull unsurenull");
  expect(judge(SAID, learner.slice(0, 1.95 * 16_000))).toBe("good4 good3 good2 good2 good4 unsurenull");

  expect(judge(SAID, new Float32Array(32_000))).toBe("quiet");
  expect(judge(SAID, hiss(new Float32Array(32_000), 0.2))).toBe("quiet");
  expect(judge(SAID, learner.slice(0, 3000))).toBe("quiet");
});

const words = { ...nets, sounds: readNets(new Uint8Array(readFileSync("public/models/words.bin")).buffer).sounds };

test("before the camera only the syllable asked for is accepted", () => {
  const heard = (index: number | null, sound: Float32Array, text = SAID) => {
    const said = listenTo(words, text, index, sound);
    return typeof said === "string" ? said : said.map((s) => `${s.sound} ${s.tone}`);
  };
  const alone = (from: number, to: number) => {
    const sound = new Float32Array(24_000);
    sound.set(learner.slice(from * 16_000, to * 16_000), 6000);
    return sound;
  };
  const [xia, shi, da] = [alone(0.33, 0.55), alone(0.7, 0.95), alone(1.72, 1.86)];
  expect(heard(0, xia)).toEqual(["good good"]);
  expect(heard(2, shi)).toEqual(["good good"]);
  expect(heard(4, da)).toEqual(["good good"]);
  expect(heard(4, da, MEANT)).toEqual(["good off"]); // dá asked for, dà said
  for (const [index, sound] of [[2, xia], [4, xia], [0, shi], [4, shi], [0, da], [2, da]] as const) {
    expect(heard(index, sound)).toEqual(["off null"]);
  }
  expect(heard(null, learner)).toEqual(Array(6).fill("good good"));
  expect(heard(null, learner, "我想喝水")).not.toContain("good good");
  expect(heard(0, new Float32Array(16_000))).toBe("quiet");
  expect(heard(0, hiss(new Float32Array(16_000), 0.2))).toBe("quiet");
  // Whatever can be practised competes with the rest.
  const known = new Set(SYLLABLES.map(String));
  const missing = SENTENCES.flatMap(([, , hanzi]) => toSyllables(hanzi)).filter((s) => !known.has(String(unitsOf(s))));
  expect(missing.map((s) => s.pinyin)).toEqual([]);
});

test("a running microphone is cut into utterances, and nothing older is held", () => {
  const cut = new Utterances(16_000, 0.4, 3);
  const feed = (sound: Float32Array) => {
    const out = [];
    for (let i = 0; i + 320 <= sound.length; i += 320) {
      const done = cut.push(sound.slice(i, i + 320));
      if (done) out.push(done);
    }
    return out;
  };
  const quiet = (seconds: number) => hiss(new Float32Array(seconds * 16_000), 0.004);
  expect(feed(quiet(5))).toEqual([]);
  const [first, ...more] = [...feed(tone(200, 200, 0.5)), ...feed(quiet(1))];
  expect(more).toEqual([]);
  expect(first.voiced).toBeCloseTo(0.5, 1);
  // The voice, a little before it and the silence that ended it: not the five seconds.
  expect(first.sound.length / 16_000).toBeLessThan(1.4);
  expect(first.sound.length / 16_000).toBeGreaterThan(1);
  // A click is no voice.
  expect([...feed(tone(200, 200, 0.04)), ...feed(quiet(1))]).toEqual([]);
  // A machine that starts up is taken for the room after a while.
  const hum = feed(tone(120, 120, 12));
  expect(hum.length).toBeLessThanOrEqual(2);
});

test("a voice belongs to a mouth that moved", () => {
  const mouth = (open: (t: number) => number) => Array.from({ length: 90 }, (_, i) => ({ t: i / 30, open: open(i / 30) }));
  expect(mouthMoved(mouth((t) => 0.05 + 0.04 * Math.sin(t * 6)), 1, 1.6)).toBe(true);
  expect(mouthMoved(mouth(() => 0.05), 1, 1.6)).toBe(true); // held open
  expect(mouthMoved(mouth(() => 0.005), 1, 1.6)).toBe(false);
  expect(mouthMoved(mouth((t) => (t < 0.5 ? 0.1 * t : 0)), 1.7, 2.2)).toBe(false); // moved, but earlier
  expect(mouthMoved([], 1, 1.6)).toBeNull();
});

test("one tone is set right in the learner's own recording", () => {
  const judge = (text: string, sound: Float32Array) => {
    const r = scoreTones(nets, text, sound, null);
    if (typeof r === "string") throw new Error(r);
    return r.results;
  };
  // Meant 达 dá, said dà; meant 假 jiǎ, said jiā.
  for (const [text, i] of [["下雨时节达家", 4], ["下雨时节大假", 5]] as const) {
    const before = judge(text, learner);
    expect(before[i].verdict).toBe("off");
    const right = correctTone(learner, learner, 16_000, before[i].you, before[i].syllable.spoken)!;
    const { sound: fixed, line, span } = right;
    expect(judge(text, fixed).map((r) => r.verdict)).toEqual(Array(6).fill("good"));
    // The neighbour's last 60 ms and a period slide into it; everything before
    // that is untouched, and nothing gets louder.
    const start = Math.floor((before[i].you[0] - 0.08) * 16_000);
    expect(fixed.slice(0, start)).toEqual(learner.slice(0, start));
    const loud = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(loud(fixed)).toBeLessThan(loud(learner) * 1.35);

    // Too short for its tone, it is drawn out; what follows is the same, later.
    const longer = fixed.length - learner.length;
    expect(longer).toBeGreaterThanOrEqual(0);
    expect(longer).toBeLessThan(0.15 * 16_000);
    expect(fixed.slice(-1600)).toEqual(learner.slice(-1600));
    // The melody that is heard is the one that is drawn, to its very end.
    const { st, middle } = pitchTrack(fixed);
    const was = pitchTrack(learner).middle;
    const off = line.slice(2, -2).flatMap((p) => {
      const v = st[Math.round(p.t * 100)];
      return v == null ? [] : [Math.abs(v + 12 * Math.log2(middle / was) - p.st!)];
    });
    expect(off.length).toBeGreaterThan(line.length / 2);
    expect(off.sort((x, y) => x - y)[Math.floor(off.length * 0.8)]).toBeLessThan(1.5);

    // Said again on its own, the syllable is judged against that voice.
    const again = (x: Float32Array, at: Span) => {
      const [a, b] = at.map((s) => Math.round(s * 16_000));
      const take = new Float32Array(48_000); // three seconds with one syllable in them
      take.set(x.slice(a, b), 20_000);
      return scoreTake(nets, text, i, before.map((r) => r.you), learner, take);
    };
    expect(again(fixed, span)).toMatchObject({ verdict: "good" });
    expect(again(learner, before[i].you)).toMatchObject({ verdict: "off" });
  }
  expect(correctTone(learner, learner, 16_000, [0.5, 0.53], 1)).toBeNull();
  expect(correctTone(new Float32Array(16_000), new Float32Array(16_000), 16_000, [0.2, 0.6], 1)).toBeNull();
  expect(scoreTake(nets, SAID, 0, [[0.2, 0.5]], learner, new Float32Array(16_000))).toBe("quiet");
  expect(scoreTake(nets, SAID, 0, [[0.2, 0.5]], learner, hiss(new Float32Array(48_000), 0.2))).toBe("quiet");
});

test("a slow syllable is shown and played to its end", () => {
  // Three tones of 0.8 s with pauses; the aligner found only their middles.
  const level = loudness(
    hiss(Float32Array.from({ length: 48_000 }, (_, i) => (i % 16_000 < 12_800 && i > 800 ? 0.3 * Math.sin(i / 12) : 0)), 0.001)
  );
  const full = widen([[0.3, 0.5], [1.2, 1.5], [2.3, 2.6]], level);
  [[0.05, 0.8], [1, 1.8], [2, 2.8]].forEach(([a, b], i) => {
    expect(Math.abs(full[i][0] - a)).toBeLessThan(0.03);
    expect(Math.abs(full[i][1] - b)).toBeLessThan(0.03);
  });
  // Without a pause neighbours meet, and never overlap.
  const joined = widen([[0.2, 0.4], [0.5, 0.7]], Array(100).fill(-20));
  expect(joined[0][1]).toBeLessThanOrEqual(joined[1][0]);
});

test("the lines are drawn from the sound that was judged", () => {
  const report = scoreTones(nets, SAID, learner, model);
  if (typeof report === "string") throw new Error(report);
  const line = pitchContour(learner);
  report.results.forEach((r) => expect(cutSyllable(line, r.you).length).toBeGreaterThan(4));
  const over = warpToModel(line, report);
  const ink = onClip(pitchContour(model), report);
  expect(Math.abs(over[0].x - ink[0].x)).toBeLessThan(0.05);
  expect(Math.abs(over[over.length - 1].x - ink[ink.length - 1].x)).toBeLessThan(0.05);
  // A syllable the recogniser did not hear is not judged by its neighbour.
  const missing = scoreTones(nets, SAID, learner, null, [true, true, true, true, true, false]);
  expect(typeof missing !== "string" && missing.results[5].verdict).toBe("unsure");
});

test("the browser hears what the networks were trained on", () => {
  // Written by tools/train-tones/front.py for the same recording.
  const { mel, melody } = hear(learner);
  const python = JSON.parse(readFileSync("e2e/voices/heard.json", "utf8")) as { at: number; mel: number[]; melody: number[] };
  const row = (g: typeof mel) => Array.from(g.v.subarray(python.at * g.cols, (python.at + 1) * g.cols));
  row(mel).forEach((v, i) => expect(v).toBeCloseTo(python.mel[i], 3));
  row(melody).forEach((v, i) => expect(v).toBeCloseTo(python.melody[i], 3));
});

test("every built-in sentence can be shown and scored", () => {
  expect(new Set(SENTENCES.map((s) => s[2])).size).toBe(48);
  for (const s of DEMO_SENTENCES) {
    const syllables = toSyllables(s.hanzi);
    expect(syllables.map(unitsOf)).not.toContain(null);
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
  const shared = /provider\.huggingface|tips\.1\.1|figures\.\d\.0/; // a product name, "~30 cm" and numbers
  for (const language of ["uz", "ru"] as const) {
    const words = flat(DICTIONARIES[language]);
    expect(words.length).toBe(en.size);
    for (const [path, text] of words) {
      expect(text.trim(), path).not.toBe("");
      if (!shared.test(path)) expect(text, `${language}${path}`).not.toBe(en.get(path));
    }
  }
});

test("the recogniser and the measured tones give one answer", () => {
  const heardAs = (transcript: string) => comparePronunciation("我喜欢学中文", transcript).mismatch;
  const report = (verdicts: (Verdict | null)[]): ToneReport => ({
    results: toSyllables("我喜欢学中文").map((syllable, i) => ({ syllable, verdict: verdicts[i], heard: 4, you: [0, 1], model: null })),
    model: null,
  });
  const good = report(["good", "good", null, "good", "good", "good"]);
  const off = report(["good", "good", null, "off", "unsure", "good"]);
  const unclear = report(["good", "good", null, "unsure", "good", "good"]);
  const tone = heardAs("我喜欢雪中文");
  const sound = heardAs("我喜欢削中文");

  expect(outcomeOf(null, null).kind).toBe("measuring");
  expect(outcomeOf(null, good).kind).toBe("right");
  expect(outcomeOf(null, off)).toMatchObject({ kind: "off", index: 3, mismatch: null });
  expect(outcomeOf(null, unclear)).toMatchObject({ kind: "unclear", index: 3 });
  expect(outcomeOf(null, "quiet").kind).toBe("unmeasured");
  // A tone from the recogniser counts only where the sound settles nothing.
  expect(outcomeOf(tone, null).kind).toBe("measuring");
  expect(outcomeOf(tone, good).kind).toBe("right");
  expect(outcomeOf(tone, unclear)).toMatchObject({ kind: "off", mismatch: tone });
  expect(outcomeOf(tone, "quiet")).toMatchObject({ kind: "off", mismatch: tone });
  // A wrong consonant or vowel always counts, and comes before a wrong tone.
  expect(outcomeOf(sound, good)).toMatchObject({ kind: "off", mismatch: sound });
  expect(heardAs("窝喜欢学中问")?.kind).toBe("tone");
  expect(heardAs("窝喜欢学东文")).toMatchObject({ kind: "initial", index: 4 });
});

test("every syllable of pinyin can be shown from the side and from the front", () => {
  // One character for every vowel, and every consonant somewhere among them.
  const said = toSyllables("爸坡的儿白飞高头半很忙冷中衣家写小秋天心强星熊五花国快水短春黄女学全军是字日人才四期吃");
  const covered = new Set<number>();
  for (const s of said) {
    const steps = mouthSteps(s);
    expect(steps.length, s.pinyin).toBeGreaterThan(0);
    unitsOf(s)!.forEach((u) => covered.add(u));
    // What is written under the drawing is the syllable itself, tone aside.
    const spelled = steps.map((q) => q.letters).join("");
    if (/^[^yw]/.test(s.initial) && !/ü|v/.test(s.final)) expect(spelled).toBe(s.initial + s.final.replace(/^v/, "ü"));
    for (const words of Object.values(DICTIONARIES)) {
      for (const q of steps) expect(words.mouth.cues[q.cue] ?? words.diagnosis.initials[q.cue], `${s.pinyin} ${q.cue}`).toBeTruthy();
    }
    const starts = stepStarts(steps, s);
    expect(starts[0]).toBe(0);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    const track = syllableTrack(s, 2);
    expect(track[track.length - 1]).toEqual({ t: 2, viseme: "sil" });
  }
  expect(UNITS.slice(1).filter((_, i) => !covered.has(i + 1))).toEqual([]);
});

test("a hard syllable comes back the next day, then later and later", () => {
  const { record, clear } = useProgress.getState();
  const day = (n: number) => new Date(2026, 0, 1 + n, 12).getTime();
  const read = (n: number, verdict: Verdict, misheard?: number) =>
    record("学", toSyllables("学").map((syllable) => ({ syllable, verdict, heard: 2, you: [0, 1], model: null })), misheard, day(n));
  const saved = () => useProgress.getState().syllables;
  const key = keyOf(toSyllables("学")[0]);
  clear();
  read(0, "good"); // never wrong: nothing to work on
  read(0, "unsure");
  expect(saved()).toEqual({});
  read(0, "good", 0); // right tone, but the sound was taken for another
  expect(dueKeys(saved(), day(0))).toEqual([]);
  expect(dueKeys(saved(), day(1))).toEqual([key]);
  for (const [at, pause] of [[1, 1], [2, 3], [5, 7], [12, 21], [33, 21]]) {
    read(at, "good");
    expect(daysLeft(saved()[key], day(at))).toBe(pause);
  }
  read(54, "good");
  read(54, "off"); // the last word of a day counts
  expect(daysLeft(saved()[key], day(54))).toBe(1);
  for (let n = 60; n < 90; n++) read(n, "good");
  expect(saved()[key].list).toHaveLength(12);
  expect(saved()[key].list[0]).toEqual({ at: day(0), ok: false });
  expect(dueSentence(DEMO_SENTENCES, saved(), day(200))!.hanzi).toContain("学");
  expect(dueSentence(DEMO_SENTENCES, saved(), day(89))).toBeNull();
  clear();
});

test("two devices' results become one, whichever comes first", () => {
  const DAY = 86_400_000;
  const day = (n: number) => 1_800_000_000_000 + n * DAY;
  const syllable = (...list: [number, boolean][]) => ({ char: "学", pinyin: "xué", tone: 2, list: list.map(([n, ok]) => ({ at: day(n), ok })) });
  const phone = clean({
    tones: { 2: [0, 1, 1] }, when: { 2: [day(1), day(1), day(3)] },
    sentences: { 我: { ok: 1, of: 2, at: day(3) }, 你: { ok: 1, of: 1, at: day(1) } },
    syllables: { k: syllable([1, false], [3, true]) },
  });
  const laptop = clean({
    tones: { 2: [0, 1, 0] }, when: { 2: [day(1), day(1), day(2)] },
    sentences: { 我: { ok: 2, of: 2, at: day(2) } },
    syllables: { k: syllable([1, false], [2, false]), m: syllable([2, false]) },
  });
  const both = merge(phone, laptop);
  expect(merge(laptop, phone)).toEqual(both);
  expect(merge(both, laptop)).toEqual(both);
  // What both already had is counted once.
  expect(both.tones[2]).toEqual([0, 1, 0, 1]);
  expect(both.sentences.我).toEqual({ ok: 1, of: 2, at: day(3) });
  expect(both.syllables.k.list.map((d) => d.ok)).toEqual([false, false, true]);
  expect(Object.keys(both.syllables)).toHaveLength(2);

  // Deleting on one device also deletes what the other still has, but nothing newer.
  const wiped = merge(both, { ...clean(null), clearedAt: day(2) });
  expect(wiped.tones[2]).toEqual([1]);
  expect(Object.keys(wiped.sentences)).toEqual(["我"]);
  expect(Object.keys(wiped.syllables)).toEqual(["k"]);
  expect(merge(wiped, both)).toEqual(wiped);

  // Results from before verdicts had a time are kept, and rubbish is not.
  expect(clean({ tones: { 1: [1, 7, 0] }, sentences: { 我: { ok: 1, of: 1, at: 5 } } })).toMatchObject({ tones: { 1: [1, 0] }, when: { 1: [5, 5] } });
  expect(clean({ tones: "x", sentences: { a: null }, syllables: [1], when: 3 })).toEqual(clean(null));
});
