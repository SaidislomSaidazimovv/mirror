/** What the recogniser heard against the target, as one large card. */
import { useMemo, useState } from "react";
import { motion, type Variants } from "motion/react";
import { cn, timestamp } from "@/lib/utils";
import { describeMismatch, type Mismatch, type MismatchKind } from "@/lib/pronunciation";
import { ease } from "@/motion/presets";
import { PracticeSquare } from "@/components/Brush";
import { ToneLine } from "@/components/ToneStaff";
import { VoiceInk, useContour } from "@/components/VoiceInk";
import { toneShape } from "@/lib/tones";

interface Props {
  /** Where the transcript left the target; null = everything matched. */
  mismatch: Mismatch | null;
  /** The attempt itself, drawn under the verdict. */
  attemptUrl?: string;
  /** When true, the card is in screen-takeover hero mode. */
  hero?: boolean;
}

// Outer card: spring entrance (800ms-ish via {stiffness 140, damping 22}).
const cardVariants: Variants = {
  hidden: { opacity: 0, scale: 0.92, y: 24 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: {
      type: "spring",
      stiffness: 140,
      damping: 22,
      mass: 1,
    },
  },
};

/**
 * v02 §6.5 internal stagger — each element gets the same fade+slide
 * variant, but the parent stamps an explicit delay (in seconds) so the
 * timing matches the spec exactly: dot+label 100ms, headline 250ms,
 * subhead 400ms, detail+phoneme box 500ms, pattern 550ms,
 * hairline+citation 600ms, footer 700ms. Each element itself fades in
 * over 500ms with --ease-out.
 */
const ITEM_DURATION = 0.5;

function itemVariantsAt(delaySec: number): Variants {
  return {
    hidden: { opacity: 0, y: 16 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: ITEM_DURATION, ease: ease.out, delay: delaySec },
    },
  };
}

// Frozen per-element delays (seconds), keyed by visual order.
const DELAYS = {
  header: 0.0,
  dot: 0.1,
  headline: 0.25,
  subhead: 0.4,
  detail: 0.5,
  phoneme: 0.5,
  hairline: 0.6,
  footer: 0.7,
} as const;

const LABEL: Record<MismatchKind, string> = {
  tone: "Tone mismatch",
  initial: "Consonant mismatch",
  final: "Vowel mismatch",
  syllable: "Different syllable",
  missing: "Syllable not heard",
};

export function DiagnosisCard({ mismatch, attemptUrl, hero = true }: Props) {
  const [stampedAt] = useState<string>(() => timestamp());
  const voice = useContour(attemptUrl);
  const strokes = useMemo(() => [{ points: voice ?? [] }], [voice]);
  const difference = mismatch && describeMismatch(mismatch);
  const at = mismatch ? `${mismatch.expected.char} (${mismatch.expected.pinyin})` : "";
  const copy = !mismatch
    ? {
        label: "Syllables matched",
        headline: "NO MISMATCH",
        subhead: "The recogniser heard every syllable.",
        detail:
          "Speech recognition guesses the likeliest sentence, so it can miss a weak tone. " +
          "The next screen draws your measured pitch against the model.",
      }
    : {
        label: LABEL[mismatch.kind],
        headline: `MISMATCH AT ${mismatch.expected.char}`,
        subhead: mismatch.heard
          ? `Expected ${at}, heard ${mismatch.heard.char} (${mismatch.heard.pinyin}).`
          : `${at} was not heard.`,
        detail: difference?.detail ?? "Say the whole sentence in one go and try again.",
      };

  return (
    <motion.div
      initial={hero ? "hidden" : false}
      animate="visible"
      variants={cardVariants}
      className={cn(
        // v02 §6.5: card sits on --bg-surface (#FFFFFF) with --radius-xl,
        // --shadow-4 (the dramatic depth), 64px padding, max-width 720px.
        // Padding scales down on mobile so the 80px display headline has
        // room to breathe instead of slamming into the card edges.
        "relative w-full max-w-260 mx-auto bg-white rounded-xl shadow-4",
        hero ? "p-6 sm:p-10 md:p-12" : "p-5 sm:p-8"
      )}
    >
      {/* Top instrument header — corner registration marks + meta line. */}
      <motion.div
        variants={itemVariantsAt(DELAYS.header)}
        className="flex items-center justify-between border-b border-line/60 pb-3 mb-8 font-data text-micro tracking-[0.2em] uppercase text-fg/60"
      >
        <div className="flex items-center gap-4">
          <CornerMark />
          <span>Syllable check</span>
        </div>
        <div className="flex items-center gap-4">
          <CornerMark mirrored />
        </div>
      </motion.div>

      <div className={cn(mismatch && "grid md:grid-cols-[minmax(0,1fr)_17rem] gap-8 lg:gap-14 items-start")}>
      <div className="min-w-0">
      {/* v02 §6.5 — pulsing red dot + L1 PATTERN DETECTED label. The
          red dot pulse is the only thing moving once the card lands. */}
      <motion.div
        variants={itemVariantsAt(DELAYS.dot)}
        className="flex items-center gap-3 mb-6"
      >
        <span
          className={cn("inline-block w-2 h-2 rounded-full", mismatch ? "bg-signal" : "bg-success")}
          style={{
            animation: "diagnosisPulse 1200ms ease-in-out infinite",
          }}
          aria-hidden
        />
        <span
          className={cn(
            "font-mono text-micro uppercase tracking-[0.22em]",
            mismatch ? "text-signal-600" : "text-success"
          )}
        >
          {copy.label}
        </span>
      </motion.div>

      {/* Headline — signal red, heavy condensed.
          v02 §5.3 text-display (80px / 0.95 line / weight 700) on
          desktop. Steps down to 36/48/60 below md so it never
          overflows narrow viewports — the 80px is the wow size, not
          a viewport-killer. `wrap-break-word` is the safety net for
          headlines like "INSUFFICIENT VOWEL SPACE" that can run
          longer than expected. */}
      <motion.h1
        variants={itemVariantsAt(DELAYS.headline)}
        className={cn(
          "font-stamp tracking-tightest wrap-break-word",
          mismatch ? "text-signal-600" : "text-success",
          hero
            ? "text-4xl sm:text-5xl md:text-6xl lg:text-[72px]"
            : "text-3xl md:text-4xl"
        )}
      >
        {copy.headline}
      </motion.h1>

      {/* Subhead — clinical descriptor.
          v02 §5.3 text-title (32px / 1.1 line / weight 500) on
          desktop, smaller on mobile. */}
      <motion.div
        variants={itemVariantsAt(DELAYS.subhead)}
        className={cn(
          "font-stamp normal-case text-fg mt-4 wrap-break-word",
          hero ? "text-xl sm:text-2xl md:text-title" : "text-lg md:text-xl"
        )}
      >
        {copy.subhead}
      </motion.div>

      {/* Detail — physician-note tone.
          v02 §5.3 text-body-lg (20px / 1.4 line). */}
      <motion.p
        variants={itemVariantsAt(DELAYS.detail)}
        className={cn(
          "text-fg/60 font-data mt-2",
          hero ? "text-body-lg" : "text-sm"
        )}
      >
        {copy.detail}
      </motion.p>

      {difference && (
        <motion.div
          variants={itemVariantsAt(DELAYS.phoneme)}
          className="mt-8 bg-muted rounded-md p-6 flex flex-wrap items-center gap-4 text-2xl"
        >
          <span className="text-fg">{difference.from}</span>
          <span className="text-fg/60" aria-hidden>
            →
          </span>
          <span className="text-signal">{difference.to}</span>
          <span className="ml-auto text-sm text-fg/60">target → heard</span>
        </motion.div>
      )}

      </div>
      {mismatch && (
        <motion.div variants={itemVariantsAt(DELAYS.detail)} className="w-full max-w-68 mx-auto">
          <PracticeSquare char={mismatch.expected.char} />
          {mismatch.kind === "tone" && mismatch.heard && (
            <div className="mt-4 grid grid-cols-2 text-center">
              <div>
                <ToneLine shape={toneShape(mismatch.expected.spoken)} width={6} delay={0.8} className="h-16" />
                <div className="mt-2 text-sm text-fg/70">Target</div>
              </div>
              <div className="text-signal-600">
                <ToneLine shape={toneShape(mismatch.heard.spoken)} width={6} delay={1.2} className="h-16" />
                <div className="mt-2 text-sm">Heard</div>
              </div>
            </div>
          )}
        </motion.div>
      )}
      </div>

      {strokes[0].points.length > 0 && (
        <motion.figure variants={itemVariantsAt(DELAYS.phoneme)} className="mt-8">
          <VoiceInk strokes={strokes} label="Your recording: height is pitch, thickness is loudness" className="h-32 sm:h-40" />
          <figcaption className="mt-2 text-sm text-fg/60">Your recording, measured from the sound itself</figcaption>
        </motion.figure>
      )}

      {/* Hairline rule — animates in left-to-right beneath the body. */}
      <motion.div
        variants={itemVariantsAt(DELAYS.hairline)}
        className="relative h-px my-8 overflow-hidden"
      >
        <div className="absolute inset-0 bg-line" />
        <div className={cn("absolute inset-y-0 left-0 animate-hairline", mismatch ? "bg-signal" : "bg-success")} />
      </motion.div>

      {/* Bottom instrument footer — frame closure. */}
      <motion.div
        variants={itemVariantsAt(DELAYS.footer)}
        className="mt-2 flex items-center justify-between border-t border-line/60 pt-3 font-data text-micro tracking-[0.2em] uppercase text-fg/60"
      >
        <div className="flex items-center gap-2">
          <CornerMark inverted />
          <span>Recorded {stampedAt}</span>
        </div>
        <div className="flex items-center gap-2">
          <span>END OF READING</span>
          <CornerMark inverted mirrored />
        </div>
      </motion.div>
    </motion.div>
  );
}

function CornerMark({ mirrored = false, inverted = false }: { mirrored?: boolean; inverted?: boolean }) {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      className={cn(
        "shrink-0 text-fg/60",
        mirrored && "scale-x-[-1]",
        inverted && "scale-y-[-1]"
      )}
      aria-hidden
    >
      <path d="M0 0 L0 6 M0 0 L6 0" stroke="currentColor" strokeWidth="1.2" fill="none" />
    </svg>
  );
}
