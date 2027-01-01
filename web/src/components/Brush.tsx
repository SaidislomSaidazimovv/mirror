import { motion } from "motion/react";
import { ease } from "@/motion/presets";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";

const RING = Array.from({ length: 11 }, (_, i) => {
  const side = i - 5;
  const from = -118 + Math.abs(side) * 1.3;
  const to = from + 338 - Math.abs(side) * 9 - (i % 3) * 13;
  const at = (deg: number, r: number) =>
    `${(100 + r * Math.cos((deg * Math.PI) / 180)).toFixed(2)} ${(100 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`;
  // The hand drifts inwards, so the ends do not meet exactly.
  const steps = 48;
  return Array.from({ length: steps + 1 }, (_, k) => {
    const t = k / steps;
    const press = 1 - 0.55 * t + 0.25 * Math.sin(t * 5);
    return `${k ? "L" : "M"}${at(from + (to - from) * t, 88 - t * 5 + side * 1.15 * press)}`;
  }).join(" ");
});

/** One brush stroke around the microphone. It closes once a voice is ready. */
export function BrushRing({ ready, className }: { ready: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 200 200" className={cn("pointer-events-none", className)} aria-hidden>
      {RING.map((d, i) => (
        <motion.path
          key={i}
          d={d}
          fill="none"
          stroke="var(--color-fg)"
          strokeWidth={Math.abs(i - 5) > 3 ? 0.9 : 1.7}
          strokeLinecap="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: ready ? 1 : 0.3, opacity: ready ? 0.92 : 0.35 }}
          transition={{ duration: ready ? 1.1 : 0.7, ease: ease.inOut, delay: i * 0.012 }}
        />
      ))}
    </svg>
  );
}

/** The maker's mark: 镜, "mirror". It closes a loop; it does not grade it. */
export function Seal({ className, delay = 0 }: { className?: string; delay?: number }) {
  const t = useT();
  return (
    <motion.span
      initial={{ opacity: 0, scale: 1.7, rotate: 5 }}
      animate={{ opacity: 1, scale: 1, rotate: -4 }}
      transition={{ duration: 0.28, ease: ease.out, delay }}
      className={cn("grid place-items-center bg-signal-deep text-white font-brush select-none", className)}
      style={{ borderRadius: "10% 7% 12% 8%", boxShadow: "inset 0 0 0 2px #C72E33, inset 0 0 0 3.5px rgba(250,250,247,.75)" }}
      role="img"
      aria-label={t.resolved.seal}
    >
      镜
    </motion.span>
  );
}

/** A character in the grid Chinese children practise writing in. */
export function PracticeSquare({ char, className }: { char: string; className?: string }) {
  return (
    <div className={cn("relative aspect-square border-2 border-signal/60 bg-surface overflow-hidden", className)} style={{ containerType: "inline-size" }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full" aria-hidden>
        <path d="M0 0L100 100M100 0L0 100M50 0V100M0 50H100" stroke="#E5484D" strokeOpacity="0.4" strokeWidth="0.5" strokeDasharray="2.4 2" />
      </svg>
      <motion.span
        lang="zh"
        initial={{ opacity: 0, scale: 1.08 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6, ease: ease.out, delay: 0.35 }}
        className="absolute inset-0 grid place-items-center font-brush leading-none text-fg"
        style={{ fontSize: "82cqw" }}
      >
        {char}
      </motion.span>
    </div>
  );
}
