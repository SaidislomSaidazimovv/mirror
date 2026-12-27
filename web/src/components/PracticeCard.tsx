import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToneLine } from "@/components/ToneStaff";
import { useT } from "@/i18n";
import { useAccount } from "@/lib/account";
import { clearClips } from "@/lib/clips";
import { DEMO_SENTENCES } from "@/lib/demoData";
import { nextSentence, useProgress, weakestTone } from "@/lib/progress";
import { toneShape } from "@/lib/tones";
import { cn } from "@/lib/utils";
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
      <ul className="grid grid-cols-2 gap-x-5 gap-y-3">
        {lists.map((list, i) => {
          const ok = list.reduce((a, b) => a + b, 0);
          return (
            <li key={i} className={cn("flex items-center gap-3", weak === i + 1 && "text-signal-600")}>
              <ToneLine shape={toneShape(i + 1)} width={7} className="h-6 w-10 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate">{t.common.tones[i + 1].split(",")[0]}</span>
                  <span className="tabular-nums text-fg/70">{list.length ? `${ok}/${list.length}` : "—"}</span>
                </div>
                <div className="mt-1 h-1 bg-fg/10" aria-hidden>
                  <div
                    className={cn("h-full", weak === i + 1 ? "bg-signal" : "bg-fg")}
                    style={{ width: `${list.length ? (ok / list.length) * 100 : 0}%` }}
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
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
