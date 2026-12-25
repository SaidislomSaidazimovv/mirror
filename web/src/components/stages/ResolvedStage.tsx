import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { useSession } from "@/store/session";
import { DEMO_SENTENCES } from "@/lib/demoData";
import { useActiveSentence } from "@/lib/activeSentence";
import { ease } from "@/motion/presets";
import { cn } from "@/lib/utils";

interface Props {
  onAgain: () => void;
  onNext: () => void;
}

/**
 * RESOLVED — one row per step, each a separate measurement. There is no
 * combined score: averaging recogniser confidence with "how much of the clip
 * you played" would say nothing about pronunciation.
 */

interface StepRow {
  key: string;
  num: string;
  label: string;
  value: number | null;
  note: string;
}

export function ResolvedStage({ onAgain, onNext }: Props) {
  const sentenceId = useSession((s) => s.sentenceId);
  const setSentenceId = useSession((s) => s.setSentenceId);
  const sentence = useActiveSentence();
  const attempts = useSession((s) => s.attemptsThisSession);

  const recordingDurationSec = useSession((s) => s.recordingDurationSec);
  const lastTranscript = useSession((s) => s.lastTranscript);
  const asrConfidence = useSession((s) => s.asrConfidence);
  const charCoveragePct = useSession((s) => s.charCoveragePct);
  const goldenListenedPct = useSession((s) => s.goldenListenedPct);
  const peakMirrorAlignmentPct = useSession((s) => s.peakMirrorAlignmentPct);

  // Skipped or unmeasured steps stay null and show a dash.
  const heardPct =
    recordingDurationSec === null || asrConfidence === null || !lastTranscript
      ? null
      : Math.round(Math.max(0, Math.min(1, asrConfidence)) * 100);

  const rows: StepRow[] = [
    { key: "speak", num: "01", label: "Clarity", value: heardPct, note: "engine confidence" },
    { key: "diagnose", num: "02", label: "Syllables", value: charCoveragePct, note: "matched" },
    { key: "golden", num: "03", label: "Model voice", value: goldenListenedPct, note: "listened" },
    { key: "mirror", num: "04", label: "Mirror", value: peakMirrorAlignmentPct, note: "best match" },
  ];

  // Sequential reveal — 120ms between rows (top of v02 §7.3 range)
  // + 600ms beat before OVERALL (v02 --duration-slow).
  const STAGGER_MS = 120;
  const FIRST_DELAY_MS = 200;
  const [revealed, setRevealed] = useState(0);
  useEffect(() => {
    const timers: number[] = [];
    rows.forEach((_, i) =>
      timers.push(
        window.setTimeout(
          () => setRevealed((r) => Math.max(r, i + 1)),
          FIRST_DELAY_MS + i * STAGGER_MS
        )
      )
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNext = () => {
    const idx = DEMO_SENTENCES.findIndex((s) => s.id === sentenceId);
    const next = DEMO_SENTENCES[(idx + 1) % DEMO_SENTENCES.length];
    setSentenceId(next.id);
    onNext();
  };

  return (
    <div className="container py-10 sm:py-16 md:py-20 grid place-items-center text-center">
      <div className="max-w-2xl w-full">
        <div className="font-data text-micro uppercase tracking-[0.22em] text-fg/40 mb-8 sm:mb-12">
          Loop {attempts.toString().padStart(2, "0")} · resolved
        </div>

        {/* Per-step report. On mobile we collapse the "note" cell
            into the label column (label on top, note underneath) so
            the row keeps three real columns instead of four cramped
            ones at 311px usable width. */}
        <div className="flex flex-col items-stretch gap-3 sm:gap-4 mb-8 text-left">
          {rows.map((row, i) => (
            <motion.div
              key={row.key}
              initial={{ opacity: 0, y: 12 }}
              animate={revealed > i ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
              transition={{ duration: 0.4, ease: ease.out }}
              className="grid grid-cols-[2.25rem_1fr_auto] sm:grid-cols-[3rem_1fr_auto_6rem] items-baseline gap-3 sm:gap-4 border-b border-line/60 pb-3"
            >
              <span className="font-data text-micro tracking-[0.22em] text-fg/40 tabular-nums">
                {row.num}
              </span>
              <div className="flex flex-col sm:contents min-w-0">
                <span className="font-stamp text-lg sm:text-xl text-fg wrap-break-word">
                  {row.label}
                </span>
                <span className="font-data text-[10px] sm:text-micro uppercase tracking-[0.22em] text-fg/40 mt-0.5 sm:mt-0">
                  {row.note}
                </span>
              </div>
              <span
                className={cn(
                  "font-mono text-xl sm:text-2xl tabular-nums text-right",
                  row.value === null
                    ? "text-fg/30"
                    : row.value >= 90
                      ? "text-success"
                      : "text-fg"
                )}
              >
                {row.value === null ? "—" : `${row.value}%`}
              </span>
            </motion.div>
          ))}
        </div>

        {/* Disclaimer + buttons */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, ease: ease.out, delay: 1.6 }}
          className="mt-10 flex flex-col items-center gap-3"
        >
          <div className="font-data text-micro uppercase tracking-[0.22em] text-fg/30">
            Practice readout, not an assessment
          </div>
          <div className="flex flex-col items-center gap-4 mt-6">
            <button
              onClick={handleNext}
              className={cn(
                "font-stamp uppercase tracking-tighter text-base text-fg",
                "transition-colors duration-200 ease-out hover:text-fg/60"
              )}
            >
              Try another sentence
            </button>
            <button
              onClick={onAgain}
              className={cn(
                "font-stamp uppercase tracking-tighter text-base text-fg/60",
                "transition-colors duration-200 ease-out hover:text-fg"
              )}
            >
              Start over
            </button>
          </div>
        </motion.div>

        {sentence && (
          <div className="mt-14 font-data text-micro uppercase tracking-[0.2em] text-fg/30">
            Just completed · {sentence.hanzi} · {sentence.pinyin}
          </div>
        )}
      </div>
    </div>
  );
}
