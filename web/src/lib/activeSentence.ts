import { useSession, type TutorLanguage } from "@/store/session";
import { getDemoSentence, type DemoSentence, type LibrarySentence } from "@/lib/demoData";

type Chosen = { customSentence: DemoSentence | null; sentenceId: string };

/** The learner's own sentence when there is one, else the chosen built-in. */
export const activeSentence = (s: Chosen): DemoSentence => s.customSentence ?? getDemoSentence(s.sentenceId);

export function useActiveSentence(): DemoSentence {
  const customSentence = useSession((s) => s.customSentence);
  const sentenceId = useSession((s) => s.sentenceId);
  return activeSentence({ customSentence, sentenceId });
}

export const meaningIn = (s: DemoSentence | LibrarySentence, language: TutorLanguage): string =>
  "meanings" in s ? s.meanings[language] : s.translation;
