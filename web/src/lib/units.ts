import type { Syllable } from "@/lib/pronunciation";

/** The sounds the aligner knows: silence, then consonants, then vowels. */
export const UNITS = (
  "_ b p m f d t n l g k h j q x zh ch sh r z c s " +
  "a o e er ai ei ao ou an en ang eng ong i ia ie iao iu ian in iang ing iong " +
  "u ua uo uai ui uan un uang ü üe üan ün ɨ"
).split(" ");

const INDEX = new Map(UNITS.map((u, i) => [u, i]));
/** Vowels as pinyin spells them after y and w. */
const AFTER_Y: Record<string, string> = { a: "ia", e: "ie", ao: "iao", ou: "iu", an: "ian", ang: "iang", ong: "iong" };
const AFTER_W: Record<string, string> = { a: "ua", o: "uo", ai: "uai", ei: "ui", an: "uan", en: "un", ang: "uang", eng: "ong" };

/** Consonant (if any) and vowel of a syllable, or null for one it cannot spell. */
export function unitsOf({ initial, final }: Pick<Syllable, "initial" | "final">): number[] | null {
  let c = initial;
  let v = final.replace(/^v/, "ü");
  if (c === "y") [c, v] = ["", AFTER_Y[v] ?? v];
  else if (c === "w") [c, v] = ["", AFTER_W[v] ?? v];
  if (/^(j|q|x)$/.test(c)) v = v.replace(/^u/, "ü");
  if (/^(zh|ch|sh|r|z|c|s)$/.test(c) && v === "i") v = "ɨ";
  v = { uen: "un", uei: "ui", iou: "iu", ue: "üe", ê: "ei" }[v] ?? v;
  const at = [...(c ? [INDEX.get(c)] : []), INDEX.get(v)];
  return at.some((x) => x === undefined) ? null : (at as number[]);
}

/** Every syllable Mandarin has, consonant first: what else could have been said. */
export const SYLLABLES: number[][] = `
_ a o e er ai ei ao ou an en ang eng i ia ie iao iu ian in iang ing iong u ua uo uai ui uan un uang ong ü üe üan ün
b a o ai ei ao an en ang eng i ie iao ian in ing u
p a o ai ei ao ou an en ang eng i ie iao ian in ing u
m a o e ai ei ao ou an en ang eng i ie iao iu ian in ing u
f a o ei ou an en ang eng u
d a e ai ei ao ou an ang eng ong i ie iao iu ian ing u uo ui uan un
t a e ai ao ou an ang eng ong i ie iao ian ing u uo ui uan un
n a e ai ei ao ou an en ang eng ong i ie iao iu ian in iang ing u uo uan ü üe
l a e ai ei ao ou an ang eng ong i ia ie iao iu ian in iang ing u uo uan un ü üe
g a e ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang
k a e ai ao ou an en ang eng ong u ua uo uai ui uan un uang
h a e ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang
j i ia ie iao iu ian in iang ing iong ü üe üan ün
q i ia ie iao iu ian in iang ing iong ü üe üan ün
x i ia ie iao iu ian in iang ing iong ü üe üan ün
zh a e ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang ɨ
ch a e ai ao ou an en ang eng ong u ua uo uai ui uan un uang ɨ
sh a e ai ei ao ou an en ang eng u ua uo uai ui uan un uang ɨ
r e ao ou an en ang eng ong u uo ui uan un ɨ
z a e ai ei ao ou an en ang eng ong u uo ui uan un ɨ
c a e ai ao ou an en ang eng ong u uo ui uan un ɨ
s a e ai ao ou an en ang eng ong u uo ui uan un ɨ`
  .trim()
  .split("\n")
  .flatMap((line) => {
    const [c, ...vowels] = line.split(" ").map((u) => INDEX.get(u)!);
    return vowels.map((v) => (c ? [c, v] : [v]));
  });
