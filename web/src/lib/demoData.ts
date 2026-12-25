export type L1 = "russian" | "uzbek";

export interface DemoSentence {
  id: string;
  hanzi: string;
  pinyin: string;
  translation: string;
  /** One entry per hanzi, punctuation excluded. */
  syllables: string[];
}

export const L1_LABELS: Record<L1, { code: string; name: string; nativeName: string }> = {
  russian: { code: "RU", name: "Russian", nativeName: "Русский" },
  uzbek: { code: "UZ", name: "Uzbek", nativeName: "O'zbek" },
};

export const DEMO_SENTENCES: DemoSentence[] = [
  {
    id: "wo_xi_huan_xue_zhong_wen",
    hanzi: "我喜欢学中文",
    pinyin: "wǒ xǐhuan xué zhōngwén",
    translation: "I like learning Chinese.",
    syllables: ["wǒ", "xǐ", "huan", "xué", "zhōng", "wén"],
  },
  {
    id: "ni_hao_wo_jiao",
    hanzi: "你好，我叫李明",
    pinyin: "nǐ hǎo, wǒ jiào lǐ míng",
    translation: "Hello, my name is Li Ming.",
    syllables: ["nǐ", "hǎo", "wǒ", "jiào", "lǐ", "míng"],
  },
  {
    id: "zhe_shi_yi_ge_yusan",
    hanzi: "这是一个绿色的雨伞",
    pinyin: "zhè shì yí gè lǜsè de yǔsǎn",
    translation: "This is a green umbrella.",
    syllables: ["zhè", "shì", "yí", "gè", "lǜ", "sè", "de", "yǔ", "sǎn"],
  },
];

export function getDemoSentence(id: string): DemoSentence | undefined {
  return DEMO_SENTENCES.find((s) => s.id === id);
}

/** Read aloud in the learner's own language to seed the voice clone. */
export const REFERENCE_SCRIPTS: Record<L1, string> = {
  russian:
    "Меня зовут Акмаль. Я живу в Ташкенте и работаю в логистике. Каждый день я работаю с китайскими партнёрами.",
  uzbek:
    "Mening ismim Akmal. Men Toshkentda yashayman va logistika sohasida ishlayman. Har kuni men xitoylik hamkorlar bilan ishlayman.",
};
