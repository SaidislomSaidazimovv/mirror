import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToneBars } from "@/components/ToneBars";
import { useT } from "@/i18n";
import { useAccount } from "@/lib/auth";
import { clearClips } from "@/lib/clips";
import { DEMO_SENTENCES } from "@/lib/demoData";
import { nextSentence, useProgress, weakestTone } from "@/lib/progress";
import { useSession } from "@/store/session";

/** What earlier attempts say to practise next. */
export function PracticeCard() {
  const t = useT();
  const progress = useProgress();
  const signedIn = useAccount((s) => s.signedIn);
  const sentenceId = useSession((s) => s.sentenceId);
  const setSentenceId = useSession((s) => s.setSentenceId);
  const weak = weakestTone(progress.tones);
  const lists = [1, 2, 3, 4].map((n) => progress.tones[n]);
  const total = lists.reduce((a, l) => a + l.length, 0);
  const known = lists.filter((l) => l.length >= 4).length;

  const go = () => {
    setSentenceId(nextSentence(DEMO_SENTENCES, progress, sentenceId, weak ?? undefined).id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="clinical-card clinical-card-interactive p-5 flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <span className="font-data text-[11px] uppercase tracking-[0.2em] text-fg/60">{t.practice.title}</span>
        <span className="text-sm text-fg/60">{t.practice.count(total)}</span>
      </div>
      <ToneBars tones={progress.tones} weak={weak} />
      <p className="font-stamp text-lg leading-snug mt-5 mb-4">
        {weak ? t.practice.weakest(t.common.tones[weak]) : known === 4 ? t.practice.even : t.practice.collecting}
      </p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3">
        <Button variant={weak ? "signal" : "outline"} size="sm" onClick={go}>
          {weak ? t.practice.go : t.practice.more} <ArrowRight className="h-4 w-4" />
        </Button>
        {/* With an account this would reach every device; the profile asks first. */}
        {!signedIn && (
          <button
            type="button"
            onClick={() => {
              progress.clear(false);
              void clearClips().catch(() => undefined);
            }}
            title={t.practice.private}
            className="text-sm text-fg/60 hover:text-fg underline underline-offset-4 decoration-line"
          >
            {t.practice.forget}
          </button>
        )}
      </div>
    </div>
  );
}
