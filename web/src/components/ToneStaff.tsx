import { useMemo } from "react";
import { motion } from "motion/react";
import { ease } from "@/motion/presets";
import { sentenceCells, SHAPE_PATH, type Shape } from "@/lib/tones";
import { cn } from "@/lib/utils";

/** One tone drawn on five ruled lines. Neighbours touch, so a sentence reads
 *  as one continuous staff. */
export function ToneLine({
  shape,
  color = "currentColor",
  width = 4,
  delay = 0,
  lines = true,
  className,
}: {
  shape: Shape | null;
  color?: string;
  width?: number;
  delay?: number;
  lines?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 100 60" preserveAspectRatio="none" className={cn("block w-full", className)} aria-hidden>
      {lines &&
        [8, 19, 30, 41, 52].map((y) => (
          <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="var(--color-fg)" strokeOpacity="0.12" vectorEffect="non-scaling-stroke" />
        ))}
      {shape && (
        <motion.g
          initial={{ clipPath: "inset(-30% 100% -30% -10%)" }}
          animate={{ clipPath: "inset(-30% -10% -30% -10%)" }}
          transition={{ duration: 0.45, ease: ease.out, delay }}
        >
          <path
            d={SHAPE_PATH[shape]}
            fill="none"
            stroke={color}
            strokeWidth={width}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </motion.g>
      )}
    </svg>
  );
}

interface Props {
  hanzi: string;
  size?: "hero" | "compact";
  /** Syllable to mark in red; the rest step back. */
  flagged?: number;
  /** 0..1 fills the sentence with gold as the model voice plays. */
  progress?: number;
}

/** The sentence with its melody written under it. */
export function ToneStaff({ hanzi, size = "hero", flagged, progress }: Props) {
  const cells = useMemo(() => sentenceCells(hanzi), [hanzi]);
  const count = cells.filter((c) => c.syllable).length;
  const fontSize =
    size === "compact"
      ? count <= 9
        ? "clamp(32px, 4.6vw, 58px)"
        : "clamp(26px, 3.4vw, 40px)"
      : count <= 6
        ? "min(11.2vw, clamp(46px, 9vw, 116px))" // six fit on a phone
        : count <= 9
          ? "clamp(42px, 6vw, 76px)"
          : "clamp(32px, 4.4vw, 52px)";

  return (
    <div className="flex flex-wrap justify-center gap-y-5" style={{ fontSize }}>
      {cells.map((c, i) => {
        const filled = progress === undefined ? null : Math.max(0, Math.min(1, progress * count - c.index));
        const isFlagged = flagged !== undefined && c.index === flagged;
        const faded = flagged !== undefined && !isFlagged;
        return (
          <div
            key={`${c.char}-${i}`}
            className={cn(
              "flex flex-col items-center transition-opacity duration-500",
              isFlagged && "text-signal-600",
              faded && "opacity-35"
            )}
            style={{ width: c.syllable ? "1.32em" : "0.6em" }}
          >
            <span
              lang="zh"
              className="font-cjk leading-[1.15]"
              style={
                filled === null || !c.syllable
                  ? undefined
                  : {
                      color: "transparent",
                      backgroundClip: "text",
                      WebkitBackgroundClip: "text",
                      backgroundImage: `linear-gradient(90deg, var(--color-gold-ink) ${filled * 100}%, var(--color-fg) ${filled * 100}%)`,
                    }
              }
            >
              {c.char}
            </span>
            <ToneLine
              shape={c.shape}
              width={size === "hero" ? 5 : 3.5}
              delay={0.15 + i * 0.09}
              color={filled ? "var(--color-gold)" : "currentColor"}
              className="h-[0.5em] mt-[0.1em] overflow-visible"
            />
            <span
              className={cn("font-data mt-2 whitespace-nowrap", isFlagged ? "" : "text-fg/70")}
              style={{ fontSize: "clamp(13px, 0.19em, 20px)" }}
            >
              {c.syllable?.pinyin ?? "\u00a0"}
            </span>
          </div>
        );
      })}
    </div>
  );
}
