import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useT } from "@/i18n";
import { meaningIn } from "@/lib/activeSentence";
import { DEMO_SENTENCES, getDemoSentence } from "@/lib/demoData";
import { useSession } from "@/store/session";
import { Badge } from "@/components/ui/badge";
import { ToneStaff } from "@/components/ToneStaff";
import { sentenceCells } from "@/lib/tones";
import { cn } from "@/lib/utils";

/**
 * Sentence the user is about to read. Two sources can fill this slot:
 *   - one of the built-in DEMO_SENTENCES (selected via the
 *     prev/next chevrons or the library), or
 *   - a custom-translated sentence the user produced via the
 *     CustomSentenceModal (lives on session.customSentence).
 *
 * The custom path hides the prev/next chevrons (there is no rotation
 * in custom space — the user picks each sentence individually from
 * the library dropdown) and adds a small "× Switch to defaults"
 * affordance that clears the custom sentence back to the demo trio.
 */
export function SentencePrompt({ allowSwitch = true }: { allowSwitch?: boolean }) {
  const t = useT();
  const uiLanguage = useSession((s) => s.uiLanguage);
  const sentenceId = useSession((s) => s.sentenceId);
  const customSentence = useSession((s) => s.customSentence);
  const setSentenceId = useSession((s) => s.setSentenceId);
  const isCustom = customSentence !== null;

  const defaultSentence = getDemoSentence(sentenceId);
  const sentence = customSentence ?? defaultSentence;

  const idx = DEMO_SENTENCES.findIndex((s) => s.id === defaultSentence.id);
  const prev = () =>
    setSentenceId(
      DEMO_SENTENCES[(idx - 1 + DEMO_SENTENCES.length) % DEMO_SENTENCES.length].id
    );
  const next = () =>
    setSentenceId(DEMO_SENTENCES[(idx + 1) % DEMO_SENTENCES.length].id);

  // Hide the prev/next chevrons whenever a custom sentence is active —
  // they would just jump to a built-in and discard the user's input.
  const sandhi = sentenceCells(sentence.hanzi).find((c) => c.syllable?.tone === 3 && c.shape === "rise");
  const showChevrons = allowSwitch && !isCustom;

  return (
    <div className="text-center">
      <div className={cn("flex items-center sm:justify-center gap-2 mb-6 h-11 sm:h-auto", !allowSwitch && "justify-center")}>
        {isCustom ? (
          <>
            <Badge variant="signal">{t.sentence.yours}</Badge>
            <button
              type="button"
              onClick={() => setSentenceId(defaultSentence.id)}
              className="font-data text-micro uppercase tracking-[0.22em] text-fg/60 hover:text-fg min-h-10 inline-flex items-center gap-1.5 transition-colors"
            >
              <X className="h-3 w-3" />
              {t.sentence.toDefaults}
            </button>
          </>
        ) : (
          <>
            {/* On a phone the arrows stand here and leave the width to the sentence. */}
            {showChevrons && <Arrow to="previous" onClick={prev} className="sm:hidden" />}
            <Badge variant="default">
              {(idx + 1).toString().padStart(2, "0")} / {DEMO_SENTENCES.length}
            </Badge>
            {showChevrons && <Arrow to="next" onClick={next} className="sm:hidden" />}
          </>
        )}
      </div>

      <div className="flex items-center justify-center gap-1 sm:gap-6">
        {showChevrons && <Arrow to="previous" onClick={prev} className="hidden sm:block" />}

        <div className="flex-1 min-w-0">
          <ToneStaff key={sentence.hanzi} hanzi={sentence.hanzi} size={allowSwitch ? "hero" : "compact"} />
          <div className="text-fg/70 text-base mt-5">{meaningIn(sentence, uiLanguage)}</div>
          {allowSwitch && sandhi && (
            <p className="text-sm text-fg/60 mt-2">
              {t.sentence.sandhi(sandhi.char)}
            </p>
          )}
        </div>

        {showChevrons && <Arrow to="next" onClick={next} className="hidden sm:block" />}
      </div>
    </div>
  );
}

function Arrow({ to, onClick, className }: { to: "previous" | "next"; onClick: () => void; className: string }) {
  const t = useT().sentence;
  const Icon = to === "previous" ? ChevronLeft : ChevronRight;
  return (
    <button type="button" onClick={onClick} aria-label={t[to]} className={cn("text-fg/60 hover:text-fg/80 transition-colors p-2.5", className)}>
      <Icon className="h-6 w-6" />
    </button>
  );
}
