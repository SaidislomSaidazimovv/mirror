import { useMemo, useState, type PointerEvent } from "react";
import { VoiceInk, useContour } from "@/components/VoiceInk";
import { useT } from "@/i18n";
import { useSession } from "@/store/session";
import { onClip, warpToModel } from "@/lib/toneScore";
import { GOLD, INK } from "@/lib/ink";
import type { PitchPoint } from "@/lib/pitch";
import { cn } from "@/lib/utils";

function nearest(points: PitchPoint[], x: number): string | null {
  const p = points.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
  if (Math.abs(p.x - x) > 0.04) return null;
  return `${p.st >= 0 ? "+" : "−"}${Math.abs(p.st).toFixed(1)}`;
}

/** The learner's stroke over the model's: syllable on syllable when the
 *  tones were measured, else simply stretched to the same length. */
export function PitchCompare({
  attemptUrl,
  modelUrl,
  playhead = null,
}: {
  attemptUrl: string;
  modelUrl: string;
  /** While the model voice plays, its stroke is painted up to here. */
  playhead?: number | null;
}) {
  const t = useT();
  const tones = useSession((s) => s.tones);
  const report = tones && typeof tones !== "string" && tones.model ? tones : null;
  const raw = useContour(attemptUrl);
  const you = useMemo(() => (raw && report ? warpToModel(raw, report) : raw), [raw, report]);
  const clip = useContour(modelUrl);
  const model = useMemo(() => (clip && report ? onClip(clip, report) : clip), [clip, report]);
  const [hover, setHover] = useState<number | null>(null);
  const strokes = useMemo(
    () => [
      { points: model ?? [], color: GOLD, weight: 1.3, until: playhead ?? 1 },
      { points: you ?? [], weight: 0.6 },
    ],
    [you, model, playhead]
  );

  if (!you || !model) return null;
  const reading = (points: PitchPoint[], x: number) => {
    const st = nearest(points, x);
    return st === null ? t.compare.noVoice : `${st} ${t.compare.st}`;
  };
  const usable = you.length > 0 && model.length > 0;
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)));
  };

  return (
    <section className="mt-5 clinical-card p-5" aria-label={t.compare.title}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="font-stamp text-lg">{t.compare.title}</h2>
        <div className="flex gap-4 text-sm text-fg/70">
          {([[t.common.you, INK, you], [t.common.model, GOLD, model]] as const).map(([name, color, line]) => (
            <span key={name} className="flex items-center gap-2">
              <span className="w-5 h-1.5 rounded-full" style={{ background: color }} aria-hidden />
              {name}
              {hover !== null && usable && (
                <span className="font-mono tabular-nums">
                  {reading(line, hover)}
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
      {usable ? (
        <>
          <div className="relative touch-pan-y" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
            <VoiceInk strokes={strokes} label={t.compare.label} className="h-56" />
            {hover !== null && (
              <span className="absolute inset-y-0 w-px bg-fg/40" style={{ left: `${hover * 100}%` }} aria-hidden />
            )}
            {/* Where each syllable of the model starts, and what it is. */}
            {report?.results.map(({ syllable, verdict }, i) => {
              const { seconds, edges } = report.model!;
              const [from, to] = [edges[2 * i][0], edges[2 * i + 1][0]];
              return (
              <span
                key={i}
                className="absolute inset-y-0 border-l border-fg/15 pointer-events-none"
                style={{ left: `${(from / seconds) * 100}%`, width: `${((to - from) / seconds) * 100}%` }}
                aria-hidden
              >
                <span
                  lang="zh"
                  className={cn(
                    "absolute inset-x-0 top-full mt-1 text-center font-cjk text-base sm:text-lg leading-none",
                    verdict === "off" ? "text-signal-600" : "text-fg/70"
                  )}
                >
                  {syllable.char}
                </span>
              </span>
              );
            })}
          </div>
          <p className={cn("text-sm text-fg/60", report ? "mt-10" : "mt-3")}>{report ? t.compare.aligned : t.compare.loose}</p>
        </>
      ) : (
        <p className="text-sm text-fg/60">
          {t.compare.quiet}
        </p>
      )}
    </section>
  );
}
