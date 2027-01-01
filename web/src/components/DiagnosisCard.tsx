/** The one result of an attempt: what to work on first, or that nothing was found. */
import { useMemo } from "react";
import { motion, type Variants } from "motion/react";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";
import type { Outcome } from "@/lib/outcome";
import { describeMismatch } from "@/lib/pronunciation";
import type { NoTones, ToneResult } from "@/lib/toneScore";
import { ease } from "@/motion/presets";
import { PracticeSquare } from "@/components/Brush";
import { ToneLine } from "@/components/ToneStaff";
import { VoiceInk, useContour } from "@/components/VoiceInk";
import { toneShape } from "@/lib/tones";

interface Props {
  outcome: Outcome;
  /** Why there are no tones, when there are none. */
  noTones: NoTones | null;
  /** The attempt itself, drawn under the verdict. */
  attemptUrl?: string;
  /** Where each syllable lies in it, once that is known. */
  results?: ToneResult[];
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
 * timing matches the spec exactly: headline 250ms,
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
  headline: 0.25,
  subhead: 0.4,
  detail: 0.5,
  phoneme: 0.5,
  hairline: 0.6,
  footer: 0.7,
} as const;

/** As many syllables as a headline holds. */
const SHOWN = 3;

const COLOR: Record<Outcome["kind"], [text: string, fill: string]> = {
  off: ["text-signal-600", "bg-signal"],
  right: ["text-success", "bg-success"],
  unclear: ["text-fg", "bg-fg/40"],
  measuring: ["text-fg", "bg-fg/40"],
  unmeasured: ["text-fg", "bg-fg/40"],
};

export function DiagnosisCard({ outcome, noTones, attemptUrl, results, hero = true }: Props) {
  const all = useT();
  const t = all.diagnosis;
  const voice = useContour(attemptUrl);
  const strokes = useMemo(() => [{ points: voice ?? [] }], [voice]);
  const { kind, mismatch, tones } = outcome;
  const [text, fill] = COLOR[kind];
  const name = (s: ToneResult["syllable"]) => `${s.char} (${s.pinyin})`;

  const chars = tones.slice(0, SHOWN).map((r) => r.syllable.char).join(" ") + (tones.length > SHOWN ? " …" : "");
  const headline = {
    off: t.headline(mismatch?.expected.char ?? chars),
    unclear: t.unclear(chars),
    right: t.right,
    measuring: t.syllablesMatch,
    unmeasured: t.syllablesMatch,
  }[kind];
  const heard = kind === "off" ? all.tones.soundedLike : all.tones.closerTo;
  const lines = mismatch
    ? [mismatch.heard ? t.expected(name(mismatch.expected), name(mismatch.heard)) : t.notHeard(name(mismatch.expected))]
    : tones
        .slice(0, SHOWN)
        .filter((r) => r.heard !== null && r.heard !== r.syllable.spoken)
        .map((r) => `${name(r.syllable)} ${heard[r.heard!]}.`);

  // Why it was wrong, or why it is not certain.
  const difference = mismatch && describeMismatch(mismatch, t);
  const toneDetail = ({ syllable, heard }: ToneResult) =>
    heard === null
      ? null
      : describeMismatch({ index: 0, kind: "tone", expected: syllable, heard: { ...syllable, spoken: heard } }, t)?.detail;
  const details = mismatch
    ? [difference?.detail ?? t.whole]
    : kind === "off"
      ? tones.slice(0, SHOWN).map((r) => (tones.length > 1 ? `${r.syllable.char}: ${toneDetail(r)}` : toneDetail(r)))
      : kind === "unclear"
        ? [t.whyUnclear]
        : kind === "right"
          ? [t.whyRight]
          : [];
  const note = kind === "measuring" ? all.tones.measuring : noTones && noTones !== "mismatch" ? all.tones.unavailable[noTones] : null;

  // The syllable to practise, with its tone against the one that was heard.
  const first = mismatch?.expected ?? (kind === "off" ? tones[0].syllable : null);
  const sung = mismatch ? (mismatch.kind === "tone" ? mismatch.heard?.spoken : null) : tones[0]?.heard;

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
        "relative w-full max-w-260 mx-auto bg-surface rounded-xl shadow-4",
        hero ? "p-6 sm:p-10 md:p-12" : "p-5 sm:p-8"
      )}
    >
      {/* Top instrument header — corner registration marks + meta line. */}
      <motion.div
        variants={itemVariantsAt(DELAYS.header)}
        className="flex items-center justify-between border-b border-line/60 pb-3 mb-5 sm:mb-8 font-data text-micro tracking-[0.2em] uppercase text-fg/60"
      >
        <div className="flex items-center gap-4">
          <CornerMark />
          {kind === "off" && <span className="text-signal-600">{t.label[mismatch?.kind ?? "tone"]}</span>}
        </div>
        <div className="flex items-center gap-4">
          <CornerMark mirrored />
        </div>
      </motion.div>

      <div className={cn(first && "grid md:grid-cols-[minmax(0,1fr)_17rem] gap-8 lg:gap-14 items-start")}>
      <div className="min-w-0" role="status">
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
          "font-stamp uppercase tracking-tightest wrap-break-word",
          text,
          hero
            ? "text-4xl sm:text-5xl md:text-6xl lg:text-[72px]"
            : "text-3xl md:text-4xl"
        )}
      >
        {headline}
      </motion.h1>

      {lines.length > 0 && (
        <motion.div
          variants={itemVariantsAt(DELAYS.subhead)}
          className={cn(
            "font-stamp normal-case text-fg mt-4 wrap-break-word",
            hero ? "text-xl sm:text-2xl md:text-title" : "text-lg md:text-xl"
          )}
        >
          {lines.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </motion.div>
      )}

      {(details.length > 0 || note) && (
        <motion.div
          variants={itemVariantsAt(DELAYS.detail)}
          className={cn("text-fg/60 font-data mt-2", hero ? "text-body-lg" : "text-sm")}
        >
          {details.map((detail) => (
            <p key={detail}>{detail}</p>
          ))}
          {note && <p className={cn(details.length > 0 && "mt-3 text-base")}>{note}</p>}
        </motion.div>
      )}

      {difference && (mismatch?.kind === "initial" || mismatch?.kind === "final") && (
        <motion.div
          variants={itemVariantsAt(DELAYS.phoneme)}
          className="mt-8 bg-muted rounded-md p-6 flex flex-wrap items-center gap-4 text-2xl"
        >
          <span className="text-fg">{difference.from}</span>
          <span className="text-fg/60" aria-hidden>
            →
          </span>
          <span className="text-signal">{difference.to}</span>
          <span className="ml-auto text-sm text-fg/60">{t.targetHeard}</span>
        </motion.div>
      )}

      </div>
      {first && (
        <motion.div variants={itemVariantsAt(DELAYS.detail)} className="w-full max-w-68 mx-auto max-md:max-w-none max-md:grid max-md:grid-cols-2 max-md:gap-5 max-md:items-center">
          <PracticeSquare key={first.char} char={first.char} />
          {sung !== null && sung !== undefined && (
            <div className="md:mt-4 grid grid-cols-2 text-center">
              <div>
                <ToneLine shape={toneShape(first.spoken)} width={6} delay={0.8} className="h-16" />
                <div className="mt-2 text-sm text-fg/70">{t.target}</div>
              </div>
              <div className="text-signal-600">
                <ToneLine shape={toneShape(sung)} width={6} delay={1.2} className="h-16" />
                <div className="mt-2 text-sm">{t.heard}</div>
              </div>
            </div>
          )}
        </motion.div>
      )}
      </div>

      {strokes[0].points.length > 0 && (
        <motion.figure variants={itemVariantsAt(DELAYS.phoneme)} className="mt-5 sm:mt-8">
          <VoiceInk strokes={strokes} label={t.recording} className="h-24 sm:h-40" />
          {results && (
            <div className="relative h-7 mt-1" aria-hidden>
              {results.map(({ syllable, you, verdict }, i) => {
                const [begin, end] = [voice![0].t, voice![voice!.length - 1].t];
                const middle = (Math.max(begin, you[0]) + Math.min(end, you[1])) / 2;
                return (
                  <span
                    key={i}
                    lang="zh"
                    className={cn("absolute -translate-x-1/2 font-cjk text-lg leading-7", verdict === "off" ? "text-signal-600" : "text-fg/70")}
                    style={{ left: `${Math.max(2, Math.min(98, ((middle - begin) / (end - begin)) * 100))}%` }}
                  >
                    {syllable.char}
                  </span>
                );
              })}
            </div>
          )}
        </motion.figure>
      )}

      {/* Hairline rule — animates in left-to-right beneath the body. */}
      <motion.div
        variants={itemVariantsAt(DELAYS.hairline)}
        className="relative h-px my-5 sm:my-8 overflow-hidden"
      >
        <div className="absolute inset-0 bg-line" />
        <div className={cn("absolute inset-y-0 left-0 animate-hairline", fill)} />
      </motion.div>

      {/* Bottom instrument footer — frame closure. */}
      <motion.div
        variants={itemVariantsAt(DELAYS.footer)}
        className="mt-2 hidden sm:flex items-center justify-between border-t border-line/60 pt-3 font-data text-micro tracking-[0.2em] uppercase text-fg/60"
      >
        <div className="flex items-center gap-2">
          <CornerMark inverted />
        </div>
        <div className="flex items-center gap-2">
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
