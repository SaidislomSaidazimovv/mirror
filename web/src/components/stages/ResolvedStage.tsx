import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { motion } from "motion/react";
import { useSession } from "@/store/session";
import { DEMO_SENTENCES } from "@/lib/demoData";
import { useT } from "@/i18n";
import { nextSentence, useProgress } from "@/lib/progress";
import { onClip, tally, warpToModel } from "@/lib/toneScore";
import { useActiveSentence } from "@/lib/activeSentence";
import { ease } from "@/motion/presets";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Seal } from "@/components/Brush";
import { ToneStaff } from "@/components/ToneStaff";
import { VoiceInk, useContour } from "@/components/VoiceInk";
import { GOLD, savePrint } from "@/lib/ink";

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
  words: [label: string, note: string];
  value: number | null;
  /** In place of a percentage, when there are too few to speak of one. */
  shown?: string;
}

export function ResolvedStage({ onAgain, onNext }: Props) {
  const t = useT();
  const sentenceId = useSession((s) => s.sentenceId);
  const setSentenceId = useSession((s) => s.setSentenceId);
  const sentence = useActiveSentence();
  const attempts = useSession((s) => s.attemptsThisSession);

  const mismatch = useSession((s) => s.mismatch);
  const tones = useSession((s) => s.tones);
  const report = tones && typeof tones !== "string" ? tones : null;
  const raw = useContour(useSession((s) => s.targetRecording)?.url);
  const you = useMemo(() => (raw && report ? warpToModel(raw, report) : raw), [raw, report]);
  const clip = useContour(useSession((s) => s.golden)?.url);
  const model = useMemo(() => (clip && report ? onClip(clip, report) : clip), [clip, report]);
  const strokes = useMemo(
    () => [{ points: model ?? [], color: GOLD, weight: 1.3 }, { points: you ?? [], weight: 0.6 }],
    [you, model]
  );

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

  // Clear verdicts only; "unclear" says nothing either way.
  const score = report && tally(report.results);

  const rows: StepRow[] = [
    { key: "speak", num: "01", words: t.resolved.rows.speak, value: heardPct },
    { key: "diagnose", num: "02", words: t.resolved.rows.diagnose, value: charCoveragePct },
    { key: "tones", num: "", words: t.resolved.rows.tones, value: score?.of ? (score.ok / score.of) * 100 : null, shown: `${score?.ok}/${score?.of}` },
    { key: "golden", num: "03", words: t.resolved.rows.golden, value: goldenListenedPct },
    { key: "mirror", num: "04", words: t.resolved.rows.mirror, value: peakMirrorAlignmentPct },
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
    setSentenceId(nextSentence(DEMO_SENTENCES, useProgress.getState(), sentenceId).id);
    onNext();
  };

  return (
    <div className="container py-8 sm:py-12 grid place-items-center grid-cols-[minmax(0,1fr)] text-center">
      <div className="w-full">
        <div className="font-data text-micro uppercase tracking-[0.22em] text-fg/60 mb-6">
          {t.resolved.loop(attempts.toString().padStart(2, "0"))}
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-10 lg:gap-14 items-center">
        {/* The loop as a signed sheet: sentence, both strokes, seal. */}
        {sentence && (
          <div className="relative bg-white shadow-4 px-5 pt-9 pb-7 sm:px-10">
            <ToneStaff hanzi={sentence.hanzi} size="compact" flagged={mismatch?.index} />
            <VoiceInk strokes={strokes} label={t.resolved.over} className="h-44 sm:h-52 mt-8" />
            <div className="mt-6 flex items-end justify-between gap-4 text-left">
              <div className="text-sm text-fg/70 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-1.5 rounded-full bg-fg" aria-hidden /> {t.common.you}
                </div>
                {model && model.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-1.5 rounded-full bg-gold" aria-hidden /> {t.common.modelVoice}
                  </div>
                )}
              </div>
              <Seal delay={0.9} className="w-16 h-16 text-[44px]" />
            </div>
          </div>
        )}
        <div>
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
              className="grid grid-cols-[2.25rem_1fr_auto] sm:grid-cols-[2.5rem_1fr_auto_4.5rem] items-baseline gap-3 sm:gap-4 border-b border-line/60 pb-3"
            >
              <span className="font-data text-micro tracking-[0.22em] text-fg/60 tabular-nums">
                {row.num}
              </span>
              <div className="flex flex-col sm:contents min-w-0">
                <span className="font-stamp text-lg sm:text-xl text-fg wrap-break-word">
                  {row.words[0]}
                </span>
                <span className="font-data text-[11px] sm:text-micro uppercase tracking-[0.22em] text-fg/60 mt-0.5 sm:mt-0">
                  {row.words[1]}
                </span>
              </div>
              <span
                className={cn(
                  "font-mono text-xl sm:text-2xl tabular-nums text-right",
                  row.value === null
                    ? "text-fg/60"
                    : row.value >= 90
                      ? "text-success"
                      : "text-fg"
                )}
              >
                {row.value === null ? "—" : (row.shown ?? `${row.value}%`)}
              </span>
            </motion.div>
          ))}
        </div>

        {/* Disclaimer + buttons */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, ease: ease.out, delay: 0.9 }}
          className="mt-8 flex flex-col items-center gap-3"
        >
          <div className="font-data text-micro uppercase tracking-[0.22em] text-fg/60">
            {t.resolved.note}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-4">
            <Button size="lg" onClick={handleNext}>
              {t.resolved.next}
            </Button>
            <Button variant="outline" size="lg" onClick={onAgain}>
              {t.resolved.again}
            </Button>
            {sentence && you && you.length > 0 && (
              <Button
                variant="ghost"
                size="lg"
                onClick={() =>
                  void savePrint({ hanzi: sentence.hanzi, pinyin: sentence.pinyin, you, model: model ?? [] })
                }
              >
                <Download className="h-4 w-4" /> {t.resolved.save}
              </Button>
            )}
          </div>
        </motion.div>
        </div>
        </div>
      </div>
    </div>
  );
}
