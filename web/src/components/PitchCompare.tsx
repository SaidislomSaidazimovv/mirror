import { useMemo, useState, type PointerEvent } from "react";
import { VoiceInk, useContour } from "@/components/VoiceInk";
import { GOLD, INK } from "@/lib/ink";
import type { PitchPoint } from "@/lib/pitch";

function nearest(points: PitchPoint[], x: number): string {
  const p = points.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
  if (Math.abs(p.x - x) > 0.04) return "no voice";
  return `${p.st >= 0 ? "+" : "−"}${Math.abs(p.st).toFixed(1)} st`;
}

/** The learner's stroke over the model's. No score: the two recordings
 *  are stretched to the same length, not aligned syllable by syllable. */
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
  const you = useContour(attemptUrl);
  const model = useContour(modelUrl);
  const [hover, setHover] = useState<number | null>(null);
  const strokes = useMemo(
    () => [
      { points: model ?? [], color: GOLD, weight: 1.3, until: playhead ?? 1 },
      { points: you ?? [], weight: 0.6 },
    ],
    [you, model, playhead]
  );

  if (!you || !model) return null;
  const usable = you.length > 0 && model.length > 0;
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)));
  };

  return (
    <section className="mt-5 clinical-card p-5" aria-label="Pitch comparison">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="font-stamp text-lg">Your tones against the model</h2>
        <div className="flex gap-4 text-sm text-fg/70">
          {([["You", INK], ["Model", GOLD]] as const).map(([name, color]) => (
            <span key={name} className="flex items-center gap-2">
              <span className="w-5 h-1.5 rounded-full" style={{ background: color }} aria-hidden />
              {name}
              {hover !== null && usable && (
                <span className="font-mono tabular-nums">
                  {nearest(name === "You" ? you : model, hover)}
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
      {usable ? (
        <>
          <div className="relative touch-pan-y" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
            <VoiceInk strokes={strokes} label="Pitch over time for your attempt and the model voice" className="h-56" />
            {hover !== null && (
              <span className="absolute inset-y-0 w-px bg-fg/40" style={{ left: `${hover * 100}%` }} aria-hidden />
            )}
          </div>
          <p className="mt-3 text-sm text-fg/60">
            Height is pitch, thickness is loudness, both measured from the recordings. Where the
            gold stroke rises and yours falls, that tone needs work.
          </p>
        </>
      ) : (
        <p className="text-sm text-fg/60">
          Your recording was too quiet or too short to measure pitch.
        </p>
      )}
    </section>
  );
}
