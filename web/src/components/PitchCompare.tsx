import { useEffect, useState, type PointerEvent } from "react";
import { contourFromUrl, type PitchPoint } from "@/lib/pitch";

const W = 600;
const H = 160;
const RANGE = 12; // semitones above and below the speaker's median
const YOU = "#3B5BA5";
const MODEL = "#A8791F";

const px = (p: PitchPoint) => p.x * W;
const py = (p: PitchPoint) => H / 2 - (Math.max(-RANGE, Math.min(RANGE, p.st)) / RANGE) * (H / 2 - 8);

/** Breaks the line wherever the voice stops, instead of bridging the gap. */
function path(points: PitchPoint[]): string {
  return points
    .map((p, i) => {
      const gap = i === 0 || p.x - points[i - 1].x > 0.04;
      return `${gap ? "M" : "L"}${px(p).toFixed(1)} ${py(p).toFixed(1)}`;
    })
    .join(" ");
}

function nearest(points: PitchPoint[], x: number): string {
  const p = points.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
  if (Math.abs(p.x - x) > 0.04) return "no voice";
  return `${p.st >= 0 ? "+" : "−"}${Math.abs(p.st).toFixed(1)} st`;
}

/** The learner's pitch line over the model's. No score: the two recordings
 *  are stretched to the same length, not aligned syllable by syllable. */
export function PitchCompare({ attemptUrl, modelUrl }: { attemptUrl: string; modelUrl: string }) {
  const [lines, setLines] = useState<{ you: PitchPoint[]; model: PitchPoint[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    setLines(null);
    setFailed(false);
    Promise.all([contourFromUrl(attemptUrl), contourFromUrl(modelUrl)])
      .then(([you, model]) => live && setLines({ you, model }))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [attemptUrl, modelUrl]);

  if (!lines && !failed) return null;
  const usable = lines && lines.you.length > 0 && lines.model.length > 0;
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)));
  };

  return (
    <section className="mt-5 clinical-card p-5" aria-label="Pitch comparison">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="font-stamp text-lg">Your tones against the model</h2>
        <div className="flex gap-4 text-sm text-fg/70">
          {([["You", YOU], ["Model", MODEL]] as const).map(([name, color]) => (
            <span key={name} className="flex items-center gap-2">
              <span className="w-4 h-0.5" style={{ background: color }} aria-hidden />
              {name}
              {hover !== null && usable && (
                <span className="font-mono tabular-nums">
                  {nearest(name === "You" ? lines.you : lines.model, hover)}
                </span>
              )}
            </span>
          ))}
        </div>
      </div>
      {usable ? (
        <>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            className="w-full h-40 touch-pan-y"
            role="img"
            aria-label="Pitch over time for your attempt and the model voice"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          >
            <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="currentColor" strokeOpacity="0.12" />
            {hover !== null && (
              <line x1={hover * W} x2={hover * W} y1="0" y2={H} stroke="currentColor" strokeOpacity="0.3" />
            )}
            {([[lines.model, MODEL], [lines.you, YOU]] as const).map(([points, color]) => (
              <path
                key={color}
                d={path(points)}
                fill="none"
                stroke={color}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          <p className="mt-3 text-sm text-fg/60">
            Measured from both recordings, each relative to its own average pitch. Compare the
            shapes: where one line rises and the other falls, that tone needs work.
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
