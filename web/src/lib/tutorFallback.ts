/**
 * Written articulation cues. Tones always use these, because the live tutor
 * kept telling learners to drop the voice after a rising tone; other sounds use
 * them when the live tutor is unreachable.
 * Deliberately about how to make the target sound only: claims about what a
 * learner's first language does belong to a source we can point at.
 */
import type { TutorExplanation, TutorLanguage } from "@/store/session";

type Cue = Record<TutorLanguage, [explanation: string, tip: string]>;

const RETROFLEX: Cue = {
  uz: ["Til uchi yuqoriga, milk orqasiga ko'tariladi, lablar cho'zilmaydi.", "Til uchini yuqoriga ko'tarib turing va havoni sekin chiqaring."],
  ru: ["Кончик языка поднят вверх, за бугорок над зубами; губы не растягиваются.", "Поднимите кончик языка, задержите его и медленно выпустите воздух."],
  en: ["The tongue tip lifts up behind the gum ridge and the lips stay unspread.", "Lift the tongue tip, hold it there and let the air out slowly."],
};
const PALATAL: Cue = {
  uz: ["Til uchi pastki tishlar orqasida turadi, tilning o'rtasi tanglayga ko'tariladi, lablar jilmaygandek cho'ziladi.", "Jilmaying, til uchini pastki tishlarga tekkizing va tovushni ayting."],
  ru: ["Кончик языка у нижних зубов, середина языка поднята к нёбу, губы растянуты, как в улыбке.", "Улыбнитесь, прижмите кончик языка к нижним зубам и произнесите звук."],
  en: ["The tongue tip rests behind the lower teeth, the middle of the tongue rises, and the lips spread as in a smile.", "Smile, touch the lower teeth with the tongue tip and say the sound."],
};

const CUES: Record<string, Cue> = {
  "ʈʂ": RETROFLEX, "ʈʂʰ": RETROFLEX, "ʂ": RETROFLEX, "ɻ": RETROFLEX,
  "tɕ": PALATAL, "tɕʰ": PALATAL, "ɕ": PALATAL,
  y: {
    uz: ["ü tovushida til «i» holatida qoladi, lablar esa «u» dagidek dumaloqlanadi.", "«i» deb cho'zing va tilni qimirlatmay lablarni dumaloqlang."],
    ru: ["В звуке ü язык стоит как для «и», а губы округлены как для «у».", "Тяните «и» и, не двигая языком, округлите губы."],
    en: ["For ü the tongue stays where it is for ee while the lips round as for oo.", "Hold ee and round your lips without moving the tongue."],
  },
  "ŋ": {
    uz: ["Bo'g'in tilning orqa qismi ko'tarilishi bilan tugaydi, til uchi tanglayga tegmaydi.", "«ng» ni burun orqali cho'zing, til uchi pastda tursin."],
    ru: ["Слог кончается подъёмом задней части языка; кончик языка нёба не касается.", "Тяните «ng» через нос, держа кончик языка внизу."],
    en: ["The syllable ends with the back of the tongue raised; the tip touches nothing.", "Hum the ng through your nose with the tongue tip down."],
  },
  "tone 1": {
    uz: ["Birinchi ton baland va tekis, oxirigacha pasaymaydi.", "Baland notani bir tekis cho'zib kuylang."],
    ru: ["Первый тон высокий и ровный, он не опускается до самого конца.", "Пропойте высокую ноту ровно, не опуская голос."],
    en: ["Tone 1 is high and level and does not drop at the end.", "Sing one high note and hold it flat."],
  },
  "tone 2": {
    uz: ["Ikkinchi ton o'rtadan yuqoriga ko'tariladi.", "Hayron bo'lib «a?» deb so'ragandek ayting."],
    ru: ["Второй тон поднимается от середины вверх.", "Скажите слог, как удивлённое «а?»."],
    en: ["Tone 2 climbs from the middle to the top.", "Say the syllable like a surprised “huh?”"],
  },
  "tone 3": {
    uz: ["Uchinchi ton past bo'ladi: ovoz tushadi va pastda qoladi.", "Ovozingizni eng past joyiga tushirib, shu yerda ushlab turing."],
    ru: ["Третий тон низкий: голос опускается и остаётся внизу.", "Опустите голос в самый низ и задержите его там."],
    en: ["Tone 3 is low: the voice drops and stays down.", "Drop to the bottom of your voice and stay there."],
  },
  "tone 3 rising": {
    uz: ["Uchinchi ton boshqa uchinchi tondan oldin ko'tarilib aytiladi, xuddi ikkinchi tondek.", "Shu bo'g'inni «a?» deb so'ragandek ko'taring, keyingisini esa past ayting."],
    ru: ["Третий тон перед другим третьим тоном поднимается, как второй.", "Поднимите этот слог, как в вопросе «а?», а следующий скажите низко."],
    en: ["A third tone rises before another third tone, just like tone 2.", "Lift this syllable like “huh?” and say the next one low."],
  },
  "neutral tone": {
    uz: ["Bu bo'g'in yengil tonda: qisqa va urg'usiz aytiladi.", "Oldingi bo'g'inni to'liq ayting, bunisini esa unga qisqa qilib ulab yuboring."],
    ru: ["Этот слог в лёгком тоне: он короткий и безударный.", "Скажите предыдущий слог полностью, а этот коротко присоедините к нему."],
    en: ["This syllable has the neutral tone: short and unstressed.", "Give the syllable before it full length and let this one follow briefly."],
  },
  "tone 4": {
    uz: ["To'rtinchi ton yuqoridan pastga keskin tushadi.", "Qat'iy buyruq bergandek qisqa ayting."],
    ru: ["Четвёртый тон резко падает сверху вниз.", "Скажите слог коротко, как твёрдый приказ."],
    en: ["Tone 4 falls sharply from top to bottom.", "Say it short and firm, like an order."],
  },
};

const GENERIC: Cue = {
  uz: ["Shu bo'g'in boshqacha eshitildi.", "Namunani sekin tezlikda tinglang va faqat shu bo'g'inni uch marta takrorlang."],
  ru: ["Этот слог прозвучал иначе.", "Послушайте образец на медленной скорости и повторите только этот слог три раза."],
  en: ["This syllable came out differently.", "Play the model slowly and repeat only this syllable three times."],
};

export const isTone = (phoneme: string) => phoneme.includes("tone");

export function getInstantTutor(phoneme: string, language: TutorLanguage): TutorExplanation {
  const [explanation, tip] = (CUES[phoneme] ?? GENERIC)[language];
  return { explanation, tip, source: isTone(phoneme) ? "guide" : "fallback", language };
}
