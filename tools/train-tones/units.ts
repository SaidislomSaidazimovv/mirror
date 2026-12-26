/** Writes what is said in each recording, in the units the app uses.
 *  node units.cjs <work folder>   (bundle first, see README) */
import fs from "node:fs";
import { toSyllables } from "@/lib/pronunciation";
import { unitsOf, UNITS } from "@/lib/units";

const work = process.argv[2];
const TONE: Record<string, number> = { "˥": 1, "˧˥": 2, "˧˩˧": 3, "˥˩": 4 };
const out: string[] = [];
let dropped = 0;

/** THCHS-30: text plus the time of every sound. */
for (const r of JSON.parse(fs.readFileSync(`${work}/thchs.json`, "utf8"))) {
  const syllables = toSyllables(r.text.replace(/ /g, ""));
  const { phones, phone_starts: from, phone_ends: to } = r;
  // One vowel per syllable; the tone is written on it, or missing when light.
  const vowels: [index: number, tone: number][] = [];
  phones.forEach((p: string, k: number) => {
    const mark = p.match(/[˥˦˧˨˩]+/u);
    if (mark) vowels.push([k, TONE[mark[0]] ?? -1]);
    else if (/^[ɤəaoiuyɛe]/u.test(p)) vowels.push([k, 0]);
  });
  const units = syllables.map(unitsOf);
  if (vowels.length !== syllables.length || units.includes(null)) {
    dropped++;
    continue;
  }
  let prev = 0;
  const spans = vowels.map(([k], i) => {
    const next = vowels[i + 1]?.[0] ?? phones.length;
    const end = /(n|ng)$/.test(syllables[i].final) && k + 1 < next && /^[nŋ]/u.test(phones[k + 1]) ? k + 1 : k;
    let start = prev;
    while (start < k && phones[start] === "[SIL]") start++;
    prev = end + 1;
    const vowel = k > start && /^[jwɥ]/u.test(phones[k - 1]) ? k - 1 : k;
    return [from[start], from[vowel], to[end]];
  });
  out.push(JSON.stringify({
    id: r.id, sp: r.speaker, units, spans,
    // The tone as said; -1 where the annotation and the dictionary disagree.
    tones: vowels.map(([, t], i) => (t === syllables[i].tone ? syllables[i].spoken : -1)),
  }));
}

/** AISHELL-3: every character with its pinyin, no times. */
const LINE = /^(\S+)\.wav\s+(.*)$/;
for (const file of ["aishell-train.txt", "aishell-test.txt"]) {
  if (!fs.existsSync(`${work}/${file}`)) continue;
  for (const line of fs.readFileSync(`${work}/${file}`, "utf8").split(/\r?\n/)) {
    const m = line.match(LINE);
    if (!m) continue;
    const said = [...m[2].matchAll(/([a-zü]+)([1-5])/g)].map(([, s, t]) => {
      const [, initial, final] = s.match(/^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(.+)$/)!;
      const fronted = initial === "y" && final.startsWith("u") ? `ü${final.slice(1)}` : final;
      return { units: unitsOf({ initial: initial ?? "", final: fronted }), tone: Number(t) % 5 };
    });
    if (!said.length || said.some((s) => !s.units)) {
      dropped++;
      continue;
    }
    const tones = said.map((s) => s.tone);
    out.push(JSON.stringify({
      id: m[1], sp: m[1].slice(0, 7), test: file.includes("test"), units: said.map((s) => s.units),
      tones: tones.map((t, i) => (t === 3 && tones[i + 1] === 3 ? 2 : t)),
    }));
  }
}
fs.writeFileSync(`${work}/units.jsonl`, out.join("\n"));

/** OMPAL: learners, with the share of teachers who found each tone right. */
if (fs.existsSync(`${work}/ompal.json`)) {
  const learners: string[] = [];
  for (const { text, ...row } of JSON.parse(fs.readFileSync(`${work}/ompal.json`, "utf8"))) {
    const syllables = toSyllables(text);
    const units = syllables.map(unitsOf);
    if (syllables.length !== row.right.length || units.includes(null)) continue;
    learners.push(JSON.stringify({ ...row, units, tones: syllables.map((s) => s.spoken) }));
  }
  fs.writeFileSync(`${work}/learners.jsonl`, learners.join("\n"));
}
fs.writeFileSync(`${work}/units.json`, JSON.stringify(UNITS));
console.log(out.length, "sentences,", dropped, "dropped");
