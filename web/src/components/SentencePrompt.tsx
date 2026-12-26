import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useT } from "@/i18n";
import { meaningIn } from "@/lib/activeSentence";
import { DEMO_SENTENCES, getDemoSentence } from "@/lib/demoData";
import { useSession } from "@/store/session";
import { Badge } from "@/components/ui/badge";
import { ToneStaff } from "@/components/ToneStaff";
import { sentenceCells } from "@/lib/tones";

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
      <div className="flex items-center justify-center gap-2 mb-6">
        {isCustom ? (
          <>
            <Badge variant="signal">{t.sentence.yours}</Badge>
            <button
              type="button"
              onClick={() => setSentenceId(defaultSentence.id)}
              className="font-data text-micro uppercase tracking-[0.22em] text-fg/60 hover:text-fg inline-flex items-center gap-1.5 transition-colors"
            >
              <X className="h-3 w-3" />
              {t.sentence.toDefaults}
            </button>
          </>
        ) : (
          <Badge variant="default">
            {t.sentence.target} · {(idx + 1).toString().padStart(2, "0")} / {DEMO_SENTENCES.length}
          </Badge>
        )}
      </div>

      <div className="flex items-center justify-center gap-1 sm:gap-6">
        {showChevrons && (
          <button
            onClick={prev}
            className="text-fg/60 hover:text-fg/80 transition-colors p-2 md:p-1"
            aria-label={t.sentence.previous}
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        <div className="flex-1 min-w-0">
          <ToneStaff key={sentence.hanzi} hanzi={sentence.hanzi} size={allowSwitch ? "hero" : "compact"} />
          <div className="text-fg/70 text-base mt-5">{meaningIn(sentence, uiLanguage)}</div>
          {allowSwitch && sandhi && (
            <p className="text-sm text-fg/60 mt-2">
              {t.sentence.sandhi(sandhi.char)}
            </p>
          )}
        </div>

        {showChevrons && (
          <button
            onClick={next}
            className="text-fg/60 hover:text-fg/80 transition-colors p-2 md:p-1"
            aria-label={t.sentence.next}
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>
    </div>
  );
}
