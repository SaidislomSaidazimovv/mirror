import { useMemo } from "react";
import { motion } from "motion/react";
import { Check, Loader2, Minus, X } from "lucide-react";
import { useT } from "@/i18n";
import { ease } from "@/motion/presets";
import { GOLD } from "@/lib/ink";
import { playSlices } from "@/lib/playSlice";
import { cutSyllable, tally, type ToneResult, type Verdict } from "@/lib/toneScore";
import { cn } from "@/lib/utils";
import { useSession } from "@/store/session";
import { VoiceInk, useContour } from "@/components/VoiceInk";

const LOOK: Record<Verdict, { icon: typeof Check; text: string }> = {
  good: { icon: Check, text: "text-success" },
  unsure: { icon: Minus, text: "text-fg/60" },
  off: { icon: X, text: "text-signal-600" },
};

/** Each syllable's tone judged on its own, from the sound. */
export function ToneReportCard() {
  const t = useT().tones;
  const tones = useSession((s) => s.tones);
  const attempt = useSession((s) => s.targetRecording);
  const golden = useSession((s) => s.golden);
  const you = useContour(attempt?.url);
  const model = useContour(golden?.url);
  const report = tones && typeof tones !== "string" ? tones : null;
  const cells = useMemo(
    () =>
      report?.results.map((r) => ({
        r,
        strokes: [
          { points: cutSyllable(model ?? [], r.model), color: GOLD, weight: 1.9 },
          { points: cutSyllable(you ?? [], r.you), weight: 0.95 },
        ],
      })),
    [report, you, model]
  );
  const score = report && tally(report.results);

  return (
    <section className="w-full max-w-260 mx-auto mt-6 clinical-card p-5 sm:p-8" aria-label={t.title}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="font-stamp text-xl sm:text-2xl">{t.title}</h2>
        {score && score.of > 0 && <span className="text-sm text-fg/70">{t.summary(score.ok, score.of)}</span>}
      </div>

      {!tones && (
        <div className="mt-5 flex items-center gap-3 text-sm text-fg/60" role="status">
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} /> {t.measuring}
        </div>
      )}
      {typeof tones === "string" && <p className="mt-4 text-sm text-fg/60">{t.unavailable[tones]}</p>}

      {cells && (
        <>
          <ul className="mt-6 grid gap-x-3 gap-y-6 grid-cols-[repeat(auto-fit,minmax(6.25rem,1fr))]">
            {cells.map(({ r, strokes }, i) => (
              <motion.li
                key={i}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: ease.out, delay: i * 0.06 }}
              >
                <button
                  type="button"
                  onClick={() =>
                    attempt &&
                    void playSlices([
                      { url: attempt.url, span: r.you },
                      ...(golden && r.model ? [{ url: golden.url, span: r.model }] : []),
                    ]).catch(() => undefined)
                  }
                  aria-label={t.listen(r.syllable.char)}
                  className="group block w-full text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-4"
                >
                  <span lang="zh" className={cn("block font-cjk text-3xl leading-tight", r.verdict === "off" && "text-signal-600")}>
                    {r.syllable.char}
                  </span>
                  <span className="block font-data text-sm text-fg/60">{r.syllable.pinyin}</span>
                  <VoiceInk
                    strokes={strokes}
                    gap={0.3}
                    label=""
                    className="mt-2 h-20 bg-white border border-line/70 group-hover:border-fg/40 transition-colors"
                  />
                  <Outcome r={r} />
                </button>
              </motion.li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-fg/60 leading-relaxed max-w-3xl">{t.note}</p>
        </>
      )}
    </section>
  );
}

function Outcome({ r }: { r: ToneResult }) {
  const t = useT().tones;
  if (!r.verdict) return <span className="mt-2 block text-sm text-fg/60">{t.light}</span>;
  const { icon: Icon, text } = LOOK[r.verdict];
  return (
    <span className={cn("mt-2 block text-sm leading-snug", text)}>
      <Icon className="inline h-3.5 w-3.5 -mt-0.5 mr-1" strokeWidth={2} aria-hidden />
      {r.verdict === "off" && r.heard !== null ? t.soundedLike[r.heard] : t.verdict[r.verdict]}
      {r.verdict === "unsure" && r.heard !== null && r.heard !== r.syllable.spoken && (
        <span className="block">{t.closerTo[r.heard]}</span>
      )}
    </span>
  );
}
