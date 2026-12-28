/** How often web/src/lib/said.ts is right.
 *  node said.cjs <work folder> <folder of single syllables, ma1.wav ...> [part] [parts] [minutes]
 *  (bundle like units.ts, see README). Each recording is offered as the
 *  syllable it is, as a random other one and as one that sounds close. */
import fs from "node:fs";
import { judge, type Said } from "@/lib/said";
import { readNets } from "@/lib/nets";
import { toSyllables } from "@/lib/pronunciation";
import { SYLLABLES, UNITS, unitsOf } from "@/lib/units";
import { SENTENCES } from "@/data/sentences";

const [work, single, part = "0", parts = "1", minutes = "1"] = process.argv.slice(2);
const file = (name: string) => readNets(new Uint8Array(fs.readFileSync(`../../web/public/models/${name}`)).buffer as ArrayBuffer);
const nets = { ...file("ear.bin"), sounds: file("words.bin").sounds };
const wav = (path: string) => {
  const b = fs.readFileSync(path);
  return Float32Array.from({ length: (b.length - 44) >> 1 }, (_, i) => b.readInt16LE(44 + i * 2) / 32768);
};
let seed = 7 + Number(part);
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const keys = SYLLABLES.map(String);
const CLOSE = [["zh", "z"], ["ch", "c"], ["sh", "s"], ["x", "sh"], ["q", "ch"], ["j", "zh"], ["n", "l"]].map((p) => p.map((u) => UNITS.indexOf(u)));

const count = new Map<string, Record<string, number>>();
const add = (name: string, answer: string) => {
  const c = count.get(name) ?? count.set(name, {}).get(name)!;
  c[answer] = (c[answer] ?? 0) + 1;
};

/** A stretch of a recording with quiet room noise around it, as a microphone gives it. */
function alone(x: Float32Array, a: number, b: number) {
  const cut = x.slice(Math.max(0, Math.round((a - 0.01) * 16000)), Math.round((b + 0.01) * 16000));
  const y = Float32Array.from({ length: cut.length + 12000 }, () => (random() - 0.5) * 0.001);
  cut.forEach((v, i) => (y[4800 + i] += v));
  return y;
}

const answer = (said: Said) => (said === "quiet" ? said : said[0].sound);

function ask(name: string, x: Float32Array, units: number[], tone: number, right = 1, sure = [1, 1]) {
  if (!tone) return;
  const said = judge(nets, [{ units, tones: [tone] }], true, x);
  if (sure.every((s) => s === 1)) add(`${name}: right syllable`, answer(said));
  if (sure.includes(-1)) add(`${name}: syllable teachers call wrong`, answer(said));
  if (said !== "quiet" && said[0].tone) {
    if (right > 0.6) add(`${name}: right tone`, said[0].tone);
    if (right < 0.4) add(`${name}: wrong tone`, said[0].tone);
  }
  const verdict = (u: string) => answer(judge(nets, [{ units: u.split(",").map(Number), tones: [tone] }], true, x));
  let other = keys[Math.floor(random() * keys.length)];
  while (other === units.join()) other = keys[Math.floor(random() * keys.length)];
  add(`${name}: another syllable`, verdict(other));
  for (const pair of CLOSE) {
    const at = units.length > 1 ? pair.indexOf(units[0]) : -1;
    const near = at < 0 ? "" : [pair[1 - at], units[1]].join();
    if (keys.includes(near)) add(`${name}: a close sound`, verdict(near));
  }
}

const started = Date.now();
const lines = (file: string) => fs.readFileSync(`${work}/${file}`, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const mine = <T,>(all: T[]) => all.map((x) => [random(), x] as const).filter((_, i) => i % Number(parts) === Number(part)).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
const until = (seconds: number) => () => Date.now() - started < seconds * 1000 * Number(minutes);
const go = <T,>(rows: T[], more: () => boolean, each: (row: T) => void) => { for (const r of rows) if (more()) each(r); else break; };

go(mine(fs.readdirSync(single)), until(12), (file) => {
  const m = file.match(/^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?([a-zü]+?)([1-4])\.wav$/);
  const units = m && unitsOf({ initial: m[1] ?? "", final: m[1] === "y" ? m[2].replace(/^u/, "ü") : m[2] });
  if (!units) return;
  const x = wav(`${single}/${file}`);
  ask("slow and alone", alone(x, 0, x.length / 16000), units, Number(m[3]));
});
go(mine(lines("lea3.jsonl").filter((q) => q.use === "exam")), until(24), (q) => {
  const x = wav(`${work}/wav/${q.id}.wav`);
  q.spans.forEach((s: number[], k: number) => {
    if (random() < (q.right[k] < 0.4 || q.sure?.[k].includes(-1) ? 1 : 0.2)) ask("learners, cut out", alone(x, s[0], s[s.length - 1]), q.units[k], q.tones[k], q.right[k], q.sure?.[k] ?? [0, 0]);
  });
});
const exam = JSON.parse(fs.readFileSync(`${work}/exam.json`, "utf8")).map((q: object, i: number) => ({ ...q, i }));
go(mine(exam.filter((q: { spans: unknown }) => q.spans) as { i: number; units: number[][]; tones: number[]; spans: number[][] }[]), until(40), (q) => {
  for (const kind of ["clean", "noise10", "far"]) {
    const x = wav(`${work}/exam/${q.i}-${kind}.wav`);
    const k = Math.floor(random() * q.units.length);
    ask(`natives ${kind}, cut out`, alone(x, q.spans[k][0], q.spans[k][1]), q.units[k], q.tones[k]);
    const share = (which: string, said: Said) => {
      if (said !== "quiet") said.forEach((s) => add(`${kind} sentence: ${which}`, s.sound));
    };
    share("its own syllables", judge(nets, q.units.map((units) => ({ units, tones: [] })), false, x));
    const other = toSyllables(SENTENCES[Math.floor(random() * SENTENCES.length)][2]);
    share("another sentence", judge(nets, other.map((s) => ({ units: unitsOf(s)!, tones: [] })), false, x));
  }
});
console.log(JSON.stringify([...count]));
