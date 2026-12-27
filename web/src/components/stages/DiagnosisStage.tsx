import { Button } from "@/components/ui/button";
import { DiagnosisCard } from "@/components/DiagnosisCard";
import { AITutorPanel } from "@/components/AITutorPanel";
import { ArrowRight } from "lucide-react";
import { SyllableWork } from "@/components/SyllableWork";
import { ToneReportCard } from "@/components/ToneReportCard";
import { useT } from "@/i18n";
import { outcomeOf } from "@/lib/outcome";
import { useSession } from "@/store/session";

interface Props {
  onContinue: () => void;
}

/**
 * DIAGNOSIS stage: deterministic — no auto-advance. The card lands,
 * the wrong tone can be heard set right and said again below it, then come
 * the tone report and the tutor. The user goes at their own pace. They advance with the gold "Hear
 * yourself correct it" button or the Enter keyboard shortcut.
 */
export function DiagnosisStage({ onContinue }: Props) {
  const t = useT().diagnosis;
  const tutor = useSession((s) => s.tutor !== null || s.tutorLoading);
  const mismatch = useSession((s) => s.mismatch);
  const tones = useSession((s) => s.tones);
  const attempt = useSession((s) => s.targetRecording);

  const outcome = outcomeOf(mismatch, tones);

  return (
    <div className="container py-8 sm:py-12 md:py-14 grid place-items-center grid-cols-[minmax(0,1fr)]">
      <DiagnosisCard
        outcome={outcome}
        noTones={typeof tones === "string" ? tones : null}
        attemptUrl={attempt?.url}
        results={tones && typeof tones !== "string" ? tones.results : undefined}
        hero
      />

      {tones && typeof tones !== "string" && attempt && (
        <SyllableWork outcome={outcome} report={tones} attemptUrl={attempt.url} />
      )}

      <ToneReportCard />

      {tutor && <AITutorPanel />}

      <div className="mt-12 flex flex-col items-center gap-3">
        <Button variant="gold" size="lg" onClick={onContinue}>
          {t.hear} <ArrowRight className="h-4 w-4" />
        </Button>
        <div className="hidden md:block font-data text-[11px] uppercase tracking-[0.22em] text-fg/60">
          {t.press} <kbd className="px-1.5 py-0.5 border border-line text-fg/60 font-data">ENTER</kbd> {t.toContinue}
        </div>
      </div>
    </div>
  );
}
