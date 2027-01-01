import { Loader2, Mic, Square } from "lucide-react";
import { MicError } from "@/components/MicError";
import type { VoiceCheck } from "@/hooks/useVoiceCheck";
import { useT, type Dictionary } from "@/i18n";
import type { Syllable } from "@/lib/pronunciation";
import type { Said } from "@/lib/said";
import { cn } from "@/lib/utils";

/** What came of the last utterance. */
export interface Answer {
  said: Said | "failed";
  /** Null when the camera saw no face. */
  moved: boolean | null;
}

/** Consonants the networks mistake for a neighbour. */
const ALIKE = /^(zh|ch|sh|z|c|s|j|q|x|n|l)$/;

/** Said right: this syllable, or every one of the sentence, no wrong tone, and
 *  not with a mouth that stood still. */
export const isRight = ({ said, moved }: Answer) =>
  typeof said !== "string" && moved !== false && said.every((s) => s.sound === "good" && s.tone !== "off");

export function wordsFor(all: Dictionary, answer: Answer, syllables: Syllable[], focus: number | null): string {
  const t = all.aloud;
  const { said, moved } = answer;
  if (said === "failed") return all.tones.unavailable.offline;
  if (said === "quiet") return t.quiet;
  if (focus === null) {
    if (said.filter((s) => s.sound === "off").length > said.length / 2) return t.otherSentence;
    const wrong = syllables.filter((_, i) => said[i]?.sound !== "good" || said[i].tone === "off");
    if (wrong.length) return t.repeat(wrong.map((s) => s.char).join(" "));
    return moved === false ? t.still : t.sentence;
  }
  const { sound, tone, heard } = said[0];
  const { pinyin, tone: own, spoken } = syllables[focus];
  if (sound === "off") return t.other;
  if (sound === "unsure") return t.unsure;
  if (moved === false) return t.still;
  if (tone === "good") return t.good(pinyin);
  if (tone === null) return t.said(pinyin);
  return tone === "off" && heard !== null && heard !== own && heard !== spoken ? t.tone(all.tones.soundedLike[heard]) : t.toneUnsure;
}

/** The voice beside the mouth: one switch, and one line that answers. */
export function VoiceBar({
  voice,
  answer,
  syllables,
  focus,
  hint,
}: {
  voice: VoiceCheck;
  answer: Answer | null;
  syllables: Syllable[];
  focus: number | null;
  /** The mouth matches although nothing was heard. */
  hint: boolean;
}) {
  const all = useT();
  const t = all.aloud;
  const on = voice.state === "on";
  const right = !!answer && isRight(answer);
  const target = focus === null ? syllables.map((s) => s.char).join("") : syllables[focus].pinyin;
  const settled = on && !!answer && !hint;
  const line = !on ? (hint ? t.needVoice : t.title) : hint ? t.silent : answer ? wordsFor(all, answer, syllables, focus) : all.work.listening(target);
  const alike = settled && right && focus !== null && ALIKE.test(syllables[focus].initial);
  // The last answer stays in sight while the next try is heard.
  const note = !on ? t.ask : voice.speaking ? t.hearing : voice.judging ? t.judging : alike ? t.close : t.private;

  return (
    <section data-own-keys className="mb-4" aria-label={t.title}>
      {/* Of one height, so that the two mouths below do not jump. */}
      <div className="clinical-card flex items-center gap-4 p-3 sm:p-4 min-h-32 sm:min-h-24">
        <button
          type="button"
          onClick={() => (on ? voice.stop() : void voice.start())}
          disabled={voice.state === "opening"}
          aria-label={on ? t.off : t.on}
          className={cn(
            "shrink-0 grid place-items-center w-12 h-12 sm:w-14 sm:h-14 rounded-full text-bg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-4 focus-visible:ring-offset-bg",
            on ? "bg-signal" : "bg-fg"
          )}
        >
          {voice.state === "opening" ? (
            <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.5} />
          ) : on ? (
            <Square className="h-4 w-4" fill="currentColor" />
          ) : (
            <Mic className="h-5 w-5" strokeWidth={1.5} />
          )}
        </button>
        <div className="min-w-0">
          <p role="status" className={cn("font-stamp text-base sm:text-lg leading-snug", settled && (right ? "text-success" : "text-signal-600"))}>
            {line}
          </p>
          <p className="mt-0.5 text-sm text-fg/60">{note}</p>
        </div>
      </div>
      {voice.fault && (
        <div className="mt-3">
          <MicError fault={voice.fault} />
        </div>
      )}
    </section>
  );
}
