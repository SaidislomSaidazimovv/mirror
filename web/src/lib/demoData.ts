import { SENTENCES, type Level, type Topic } from "@/data/sentences";
import { toSyllables } from "@/lib/pronunciation";
import type { TutorLanguage } from "@/store/session";

export type L1 = "russian" | "uzbek";

export interface DemoSentence {
  id: string;
  hanzi: string;
  pinyin: string;
  /** The learner's own words for a custom sentence, English for a built-in one. */
  translation: string;
  /** One entry per hanzi, punctuation excluded. */
  syllables: string[];
}

export interface LibrarySentence extends DemoSentence {
  topic: Topic;
  level: Level;
  meanings: Record<TutorLanguage, string>;
}

export const L1_LABELS: Record<L1, string> = { russian: "Русский", uzbek: "O'zbek" };

/** These three are the only ones with a recorded mouth track in public/demo. */
const TRACK_ID: Record<string, string> = {
  我喜欢学中文: "wo_xi_huan_xue_zhong_wen",
  "你好，我叫李明": "ni_hao_wo_jiao",
  这是一个绿色的雨伞: "zhe_shi_yi_ge_yusan",
};

export const DEFAULT_SENTENCE = TRACK_ID["我喜欢学中文"];

export const DEMO_SENTENCES: LibrarySentence[] = SENTENCES.map(([topic, level, hanzi, uz, ru, en]) => {
  const syllables = toSyllables(hanzi).map((s) => s.pinyin);
  return {
    id: TRACK_ID[hanzi] ?? hanzi,
    hanzi,
    syllables,
    pinyin: syllables.join(" "),
    translation: en,
    topic,
    level,
    meanings: { uz, ru, en },
  };
});

export function getDemoSentence(id: string): LibrarySentence {
  return DEMO_SENTENCES.find((s) => s.id === id) ?? DEMO_SENTENCES.find((s) => s.id === DEFAULT_SENTENCE)!;
}

/** Read aloud in the learner's own language to seed the voice clone. */
export const REFERENCE_SCRIPTS: Record<L1, string> = {
  russian:
    "Меня зовут Акмаль. Я живу в Ташкенте и работаю в логистике. Каждый день я работаю с китайскими партнёрами.",
  uzbek:
    "Mening ismim Akmal. Men Toshkentda yashayman va logistika sohasida ishlayman. Har kuni men xitoylik hamkorlar bilan ishlayman.",
};
