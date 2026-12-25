import { Button } from "@/components/ui/button";
import { DiagnosisCard } from "@/components/DiagnosisCard";
import { AITutorPanel } from "@/components/AITutorPanel";
import { ArrowRight } from "lucide-react";
import { useSession, type TutorLanguage } from "@/store/session";
import { mismatchPhoneme } from "@/lib/pronunciation";
import { useActiveSentence } from "@/lib/activeSentence";

interface Props {
  /**
   * Called when the user re-requests the Gemini explanation in a new
   * language — App.tsx owns the actual fetch since it has all the
   * diagnosis context.
   */
  onTutorLanguageChange?: (lang: TutorLanguage) => void;
  onContinue: () => void;
}

/**
 * DIAGNOSIS stage: deterministic — no auto-advance. The card lands,
 * the AI Tutor panel below it streams Gemini's explanation, and the
 * user reads at their own pace. They advance with the gold "Hear
 * yourself correct it" button or the Enter keyboard shortcut.
 */
export function DiagnosisStage({ onTutorLanguageChange, onContinue }: Props) {
  const mismatch = useSession((s) => s.mismatch);
  const attempt = useSession((s) => s.targetRecording);
  const sentence = useActiveSentence();

  if (!sentence) return null;

  return (
    <div className="container py-8 sm:py-12 md:py-14 grid place-items-center grid-cols-[minmax(0,1fr)]">
      <DiagnosisCard mismatch={mismatch} attemptUrl={attempt?.url} hero />

      {mismatch && mismatchPhoneme(mismatch) && (
        <AITutorPanel onLanguageChange={onTutorLanguageChange} />
      )}

      <div className="mt-12 flex flex-col items-center gap-3">
        <Button variant="gold" size="lg" onClick={onContinue}>
          Hear the model voice <ArrowRight className="h-4 w-4" />
        </Button>
        <div className="font-data text-[11px] uppercase tracking-[0.22em] text-fg/60">
          Press <kbd className="px-1.5 py-0.5 border border-line text-fg/60 font-data">ENTER</kbd> to continue
        </div>
      </div>
    </div>
  );
}
