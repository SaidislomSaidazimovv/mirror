import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Loader2, Mic, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MicError } from "@/components/MicError";
import { KeepVoice } from "@/components/KeepVoice";
import { VoiceInk, useContour } from "@/components/VoiceInk";
import { useRecorder } from "@/hooks/useRecorder";
import { useT } from "@/i18n";
import { useActiveSentence } from "@/lib/activeSentence";
import { keepClips } from "@/lib/clips";
import { correctAttempt, measureTake } from "@/lib/ear";
import { GOLD } from "@/lib/ink";
import type { Outcome } from "@/lib/outcome";
import { playSlices } from "@/lib/playSlice";
import { cutSyllable, type TakeResult, type ToneReport } from "@/lib/toneScore";
import { cn } from "@/lib/utils";

const TAKE_SECONDS = 3;

type Take = { url: string; result: TakeResult | "failed" };

/** Where the tones of an outcome lie in the report; those not said are left out. */
function toneTargets({ mismatch, tones }: Outcome, { results }: ToneReport): number[] {
  const found = mismatch ? (mismatch.kind === "tone" ? [mismatch.index] : []) : tones.map((r) => results.indexOf(r));
  return found.filter((i) => results[i]?.heard != null && results[i].syllable.spoken > 0);
}

/**
 * The way from a wrong tone to a right one: hear your own recording with that
 * tone set right, then say the one syllable again, not the whole sentence.
 */
export function SyllableWork({ outcome, report, attemptUrl }: { outcome: Outcome; report: ToneReport; attemptUrl: string }) {
  const t = useT().work;
  // Fixed on arrival: the report is replaced once more when the model voice is
  // in, and the work must not start over then.
  const [targets] = useState(() => toneTargets(outcome, report));
  const [at, setAt] = useState(targets[0]);
  const [done, setDone] = useState<number[]>([]);
  if (at === undefined) return null;
  const next = targets.find((i) => i !== at && !done.includes(i));

  return (
    <section data-own-keys className="w-full max-w-260 mx-auto mt-6 clinical-card p-5 sm:p-8" aria-label={t.title(report.results[at].syllable.char)}>
      {targets.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-5">
          {targets.map((i) => (
            <button
              key={i}
              type="button"
              aria-pressed={i === at}
              onClick={() => setAt(i)}
              className={cn(
                "h-11 min-w-11 px-3 border font-cjk text-xl inline-flex items-center gap-1.5 transition-colors",
                i === at ? "border-fg bg-fg text-bg" : "border-line text-fg/70 hover:border-fg/40"
              )}
            >
              {report.results[i].syllable.char}
              {done.includes(i) && <Check className="h-4 w-4 text-success" aria-hidden />}
            </button>
          ))}
        </div>
      )}
      <OneSyllable
        key={at}
        index={at}
        report={report}
        attemptUrl={attemptUrl}
        onRight={() => setDone((d) => [...d.filter((i) => i !== at), at])}
        next={done.includes(at) && next !== undefined ? { char: report.results[next].syllable.char, go: () => setAt(next) } : null}
      />
      <KeepVoice className="mt-6 pt-5 border-t border-line" onKeep={() => keepClips(report.results, attemptUrl)} />
    </section>
  );
}

function OneSyllable({
  index,
  report,
  attemptUrl,
  onRight,
  next,
}: {
  index: number;
  report: ToneReport;
  attemptUrl: string;
  onRight: () => void;
  next: { char: string; go: () => void } | null;
}) {
  const all = useT();
  const t = all.work;
  const { hanzi } = useActiveSentence();
  const { results } = report;
  const { syllable, you: span } = results[index];

  // undefined while it is being made, null when it cannot be.
  const [right, setRight] = useState<Awaited<ReturnType<typeof correctAttempt>>>();
  const tone = syllable.spoken;
  const [from, to] = span;
  useEffect(() => {
    let live = true;
    let url: string | undefined;
    correctAttempt(attemptUrl, [from, to], tone)
      .catch(() => null)
      .then((made) => {
        url = made?.url;
        if (live) setRight(made);
        else if (url) URL.revokeObjectURL(url);
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [attemptUrl, from, to, tone]);

  const yours = useContour(attemptUrl);
  const strokes = useMemo(
    () => [
      { points: cutSyllable(right?.line ?? [], right?.span ?? null), color: GOLD, weight: 1.7 },
      { points: cutSyllable(yours ?? [], [from, to]) },
    ],
    [yours, right, from, to]
  );
  // The whole sentence, because a tone is heard against the rest of the voice.
  // Drawn out, the syllable moves the end of the sentence.
  const [begin, end] = [results[0].you[0], results[results.length - 1].you[1]];
  const play = (url: string, longer = 0) => void playSlices([{ url, span: [begin, end + longer] }]).catch(() => undefined);

  const [take, setTake] = useState<Take | null>(null);
  const [judging, setJudging] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => () => void (take && URL.revokeObjectURL(take.url)), [take]);

  const judge = useCallback(
    async ({ url }: { url: string }) => {
      setJudging(true);
      const result = await measureTake(hanzi, index, results.map((r) => r.you), attemptUrl, url).catch(() => "failed" as const);
      if (!live.current) return URL.revokeObjectURL(url);
      setJudging(false);
      setTake({ url, result });
      if (typeof result !== "string" && result.verdict === "good") onRight();
    },
    // `results` and `onRight` change identity while the parent re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hanzi, index, attemptUrl]
  );
  const rec = useRecorder(TAKE_SECONDS, judge);
  const recording = rec.state === "recording";
  const press = async () => {
    if (!recording) return void rec.start();
    const result = await rec.stop();
    if (result) await judge(result);
  };

  const result = take?.result;
  const said =
    result === undefined
      ? null
      : result === "quiet"
        ? t.quiet
        : result === "failed"
          ? all.tones.unavailable.offline
          : result.verdict === "good"
            ? t.good(syllable.char)
            : result.verdict === "off" && result.heard !== syllable.spoken
              ? t.off(all.tones.soundedLike[result.heard])
              : t.unsure;
  const isRight = typeof result === "object" && result.verdict === "good";

  return (
    <div className="grid md:grid-cols-2 gap-6 md:gap-10 items-center">
      <div>
        <VoiceInk strokes={strokes} gap={0.3} label={t.line} className="h-28 sm:h-36" />
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button variant="outline" size="lg" className="px-2" onClick={() => play(attemptUrl)}>
            <Play className="h-4 w-4" /> {t.mine}
          </Button>
          <Button variant="gold" size="lg" className="px-2" disabled={!right} onClick={() => right && play(right.url, Math.max(0, right.span[1] - to))}>
            {right === undefined ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} {t.right}
          </Button>
        </div>
        <p className="mt-3 text-sm text-fg/60">{right === null ? t.tooShort : t.both}</p>
      </div>

      <div>
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={press}
            disabled={judging || rec.state === "processing"}
            aria-label={recording ? t.stop : t.say(syllable.char)}
            className={cn(
              "shrink-0 grid place-items-center w-20 h-20 rounded-full text-bg shadow-2 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-4 focus-visible:ring-offset-bg",
              recording ? "bg-signal" : "bg-fg"
            )}
          >
            {judging ? (
              <Loader2 className="h-7 w-7 animate-spin" strokeWidth={1.5} />
            ) : recording ? (
              <Square className="h-6 w-6" fill="currentColor" />
            ) : (
              <Mic className="h-7 w-7" strokeWidth={1.5} />
            )}
          </button>
          <div className="min-w-0" role="status">
            <div className={cn("font-stamp text-xl leading-snug", isRight ? "text-success" : result && !recording && "text-signal-600")}>
              {recording ? t.listening(syllable.pinyin) : (!judging && said) || t.say(syllable.char)}
            </div>
            <p className="mt-1 text-sm text-fg/60">{result && !isRight && !recording && !judging ? t.again : t.hint}</p>
          </div>
        </div>
        <MicError fault={rec.error} />
        {take && !recording && !judging && (
          <div className="mt-5 flex flex-wrap gap-3">
            {typeof result === "object" && (
              <Button
                variant="outline"
                onClick={() =>
                  void playSlices([
                    { url: attemptUrl, span: [from, to] },
                    { url: take.url, span: result.span },
                  ]).catch(() => undefined)
                }
              >
                <Play className="h-4 w-4" /> {t.compare}
              </Button>
            )}
            {isRight && next && (
              <Button onClick={next.go}>
                {t.next(next.char)} <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
