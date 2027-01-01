import { useEffect, useRef, type RefObject } from "react";
import type { MouthSample } from "@/lib/movementMatch";
import { GOLD } from "@/lib/ink";
import { useInk } from "@/lib/theme";
import { useT } from "@/i18n";

/** The last few seconds of both mouths, opening upwards, newest on the right.
 *  These are the two curves the movement score compares. */
export function OpeningTrace({
  samples,
  targetAt,
  windowSec,
}: {
  samples: RefObject<MouthSample[]>;
  targetAt: (t: number) => number;
  windowSec: number;
}) {
  const t = useT();
  const ref = useRef<HTMLCanvasElement>(null);
  const ink = useInk();
  const targetRef = useRef(targetAt);
  targetRef.current = targetAt;

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const el = ref.current;
      const ctx = el?.getContext("2d");
      if (!el || !ctx) return;
      const dpr = window.devicePixelRatio || 1;
      const [w, h] = [el.clientWidth, el.clientHeight];
      if (el.width !== Math.round(w * dpr)) el.width = Math.round(w * dpr);
      if (el.height !== Math.round(h * dpr)) el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.15;
      ctx.fillRect(0, h - 1, w, 1);
      ctx.globalAlpha = 1;
      ctx.lineCap = ctx.lineJoin = "round";

      const now = performance.now() / 1000;
      const plot = (points: [number, number][], color: string, width: number) => {
        if (points.length < 2) return;
        const lo = Math.min(...points.map((p) => p[1]));
        const span = Math.max(...points.map((p) => p[1])) - lo;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        // A mouth that barely moves stays a flat line instead of being scaled up.
        points.forEach(([t, v], i) =>
          ctx[i ? "lineTo" : "moveTo"](w - ((now - t) / windowSec) * w, h - 5 - ((v - lo) / Math.max(span, 0.03)) * (h - 12))
        );
        ctx.stroke();
      };
      plot(
        Array.from({ length: 121 }, (_, i) => {
          const t = now - windowSec * (1 - i / 120);
          return [t, targetRef.current(t)];
        }),
        GOLD,
        7
      );
      plot((samples.current ?? []).map((s) => [s.t, s.open]), ink, 3);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [samples, windowSec, ink]);

  return (
    <figure className="min-w-0">
      <canvas ref={ref} className="block w-full h-24" role="img" aria-label={t.mirror.trace} />
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-fg/70">
        <span className="flex items-center gap-2">
          <span className="w-5 h-1.5 rounded-full bg-gold" aria-hidden /> {t.mirror.modelOpening}
        </span>
        <span className="flex items-center gap-2">
          <span className="w-5 h-1 rounded-full bg-fg" aria-hidden /> {t.mirror.yours}
        </span>
      </figcaption>
    </figure>
  );
}
