/** Turns readings of the same text by two speakers into training lines.
 *  node features.cjs <work folder> <part> <parts>   (bundle first, see README) */
import fs from "node:fs";
import { align } from "@/lib/align";
import { pitchTrack } from "@/lib/pitch";
import { toSyllables, type Syllable } from "@/lib/pronunciation";
import { toneFeatures, type Span } from "@/lib/toneFeatures";

const [, , work, part, parts] = process.argv;
const RATE = 16_000;
const TONE: Record<string, number> = { "˥": 1, "˧˥": 2, "˧˩˧": 3, "˥˩": 4 };

interface Reading {
  id: string;
  speaker: string;
  /** Same text, so the two can be lined up. */
  key: string;
  syllables: Syllable[];
  spans: Span[];
  /** Whether the annotated tone is the dictionary one. */
  agrees: boolean[];
}

function readWav(id: string): Float32Array {
  const b = fs.readFileSync(`${work}/${id}.wav`);
  let p = 12;
  while (b.toString("latin1", p, p + 4) !== "data") p += 8 + b.readUInt32LE(p + 4);
  const n = Math.min(b.readUInt32LE(p + 4), b.length - p - 8) >> 1;
  return Float32Array.from({ length: n }, (_, i) => b.readInt16LE(p + 8 + i * 2) / 32768);
}

function parse(r: Record<string, never>): Reading | null {
  const { utt_id: id, speaker_id: speaker, text, phones, phone_starts, phone_ends } = r as unknown as {
    utt_id: string; speaker_id: string; text: string; phones: string[]; phone_starts: number[]; phone_ends: number[];
  };
  const syllables = toSyllables(text.replace(/ /g, ""));
  // One vowel per syllable; the tone is written on it, or missing when light.
  const vowels: [index: number, tone: number][] = [];
  phones.forEach((p, k) => {
    const mark = p.match(/[˥˦˧˨˩]+/u);
    if (mark) vowels.push([k, TONE[mark[0]] ?? -1]);
    else if (/^[ɤəaoiuyɛe]/u.test(p)) vowels.push([k, 0]);
  });
  if (vowels.length !== syllables.length) return null;
  let prev = 0;
  const spans = vowels.map(([k], i): Span => {
    const next = vowels[i + 1]?.[0] ?? phones.length;
    const end = /(n|ng)$/.test(syllables[i].final) && k + 1 < next && /^[nŋ]/u.test(phones[k + 1]) ? k + 1 : k;
    let start = prev;
    while (start < k && phones[start] === "[SIL]") start++;
    prev = end + 1;
    return [phone_starts[start], phone_ends[end]];
  });
  const agrees = vowels.map(([, t], i) => t === syllables[i].tone);
  return { id, speaker, key: `${id[0]}${id.split("_")[1]}${text}`, syllables, spans, agrees };
}

const readings: Reading[] = JSON.parse(fs.readFileSync(`${work}/meta.json`, "utf8")).map(parse).filter(Boolean);
const same = new Map<string, Reading[]>();
for (const r of readings) same.set(r.key, [...(same.get(r.key) ?? []), r]);

let seed = Number(part) + 1;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

/** The words from..to, with a little silence around them. */
function phrase(r: Reading, from: number, to: number): { sound: Float32Array; spans: Span[] } {
  const sound = readWav(r.id);
  const start = Math.max(0, r.spans[from][0] - 0.12);
  const end = Math.min(sound.length / RATE, r.spans[to][1] + 0.15);
  return {
    sound: sound.slice(start * RATE, end * RATE),
    spans: r.spans.slice(from, to + 1).map(([a, b]): Span => [a - start, b - start]),
  };
}

/** Slower and lower, as learners speak more slowly than these readers. */
function slowed(x: Float32Array, rate: number): Float32Array {
  return Float32Array.from({ length: Math.floor((x.length - 1) / rate) }, (_, i) => {
    const p = i * rate;
    const k = Math.floor(p);
    return x[k] + (x[k + 1] - x[k]) * (p - k);
  });
}

const round = (v: number[] | null) => v && v.map((n) => Number(n.toFixed(3)));
const file = `${work}/features_${part}.jsonl`;
fs.writeFileSync(file, "");
let count = 0;
for (let pass = 0; pass < 4; pass++) {
  for (const r of readings) {
    if (count++ % Number(parts) !== Number(part)) continue;
    const others = same.get(r.key)!.filter((o) => o !== r);
    if (!others.length) continue;
    const model = others[Math.floor(random() * others.length)];
    const length = 4 + Math.floor(random() * 8);
    const from = Math.floor(random() * Math.max(1, r.syllables.length - length));
    const to = Math.min(r.syllables.length, from + length) - 1;
    const a = phrase(model, from, to);
    const b = phrase(r, from, to).sound;
    const learner = r.speaker[0] === "D" || random() < 0.5 ? b : slowed(b, 0.72 + random() * 0.28);
    const line = align(a.sound, learner);
    const [yours, theirs] = [pitchTrack(learner), pitchTrack(a.sound)];
    if (!line || !yours.st.length || !theirs.st.length) continue;
    const tones = r.syllables.slice(from, to + 1).map((s) => s.spoken);
    const spans = a.spans.map(([x, y]): Span => [line.map(x), line.map(y)]);
    const row = {
      sp: r.speaker,
      tones,
      ok: r.agrees.slice(from, to + 1),
      f: spans.map((_, i) => round(toneFeatures(yours, spans, i, tones))),
      m: spans.map((_, i) => round(toneFeatures(theirs, a.spans, i, tones))),
    };
    fs.appendFileSync(file, `${JSON.stringify(row)}\n`);
  }
}
