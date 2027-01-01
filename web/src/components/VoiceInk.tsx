import { useEffect, useRef, useState } from "react";
import { useInk } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { contourFromUrl, type PitchPoint } from "@/lib/pitch";
import { drawInk, drawStaff } from "@/lib/ink";

export interface InkStroke {
  points: PitchPoint[];
  color?: string;
  /** Thickness against the default, to lay one voice over another. */
  weight?: number;
  /** Paint only up to this share of the width. */
  until?: number;
}

interface Props {
  strokes: InkStroke[];
  label: string;
  className?: string;
  /** Widest silence, as a share of the width, that still joins two points. */
  gap?: number;
}

/** Voices painted on a five-line tone staff. */
export function VoiceInk({ strokes, label, className, gap }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ink = useInk();
  const [size, setSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const el = ref.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = size.w * dpr;
    el.height = size.h * dpr;
    ctx.scale(dpr, dpr);
    const box = { x: 0, y: 0, ...size };
    drawStaff(ctx, box, ink);
    for (const { points, color = ink, ...look } of strokes) drawInk(ctx, points, box, { ...look, color, gap });
  }, [strokes, size, gap, ink]);

  return <canvas ref={ref} role="img" aria-label={label} className={cn("block w-full", className)} />;
}

/** Null while measuring; empty when the clip is missing or has no voice. */
export function useContour(url: string | undefined): PitchPoint[] | null {
  const [points, setPoints] = useState<PitchPoint[] | null>(null);
  useEffect(() => {
    let live = true;
    setPoints(url ? null : []);
    if (url) {
      contourFromUrl(url)
        .then((p) => live && setPoints(p))
        .catch(() => live && setPoints([]));
    }
    return () => {
      live = false;
    };
  }, [url]);
  return points;
}
