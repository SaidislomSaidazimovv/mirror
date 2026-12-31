import { useEffect, useMemo, useRef, useState } from "react";
import { CircleCheck, Pause, Play, TriangleAlert } from "lucide-react";
import { ToneStaff } from "@/components/ToneStaff";
import { useContour, VoiceInk } from "@/components/VoiceInk";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

/**
 * A real recording with one tone wrong and right. What is said about it here
 * is what scoreTones finds in the two files; e2e/logic.spec.ts holds it to that.
 */
export const EXAMPLE = {
  hanzi: "下雨时节大家",
  /** The syllable whose tone differs. */
  index: 4,
  /** `span`: where it lies in the file, in seconds. */
  wrong: { url: "/demo/tone/wrong.wav", heard: 2, verdict: "off", span: [1.69, 1.92] },
  right: { url: "/demo/tone/right.wav", heard: 4, verdict: "good", span: [1.72, 1.86] },
} as const;
const KINDS = ["wrong", "right"] as const;
type Kind = (typeof KINDS)[number];

export function ToneExample() {
  const t = useT().welcome.example;
  const [kind, setKind] = useState<Kind>("wrong");
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const [seconds, setSeconds] = useState(0);
  const { url, span: [from, to] } = EXAMPLE[kind];
  const contour = useContour(url);
  const strokes = useMemo(() => {
    const line = seconds && contour ? contour.map((p) => ({ ...p, x: p.t / seconds })) : [];
    const inside = (p: { t: number }) => p.t >= from && p.t <= to;
    return [
      { points: line.filter((p) => !inside(p)), weight: 0.7 },
      { points: line.filter(inside), weight: 1.1, color: kind === "wrong" ? "#C72E33" : "#16804A" },
    ];
  }, [contour, seconds, from, to, kind]);

  useEffect(() => {
    const a = audio.current;
    return () => a?.pause();
  }, []);

  const play = (k: Kind) => {
    const a = audio.current;
    if (!a) return;
    if (playing && k === kind) return a.pause();
    setKind(k);
    // Set here and not on the next render: iOS plays only within the tap itself.
    if (!a.src.endsWith(EXAMPLE[k].url)) a.src = EXAMPLE[k].url;
    a.currentTime = 0;
    a.play().catch(() => setPlaying(false));
  };

  const wrong = kind === "wrong";
  const Mark = wrong ? TriangleAlert : CircleCheck;
  return (
    <section className="clinical-card p-4 sm:p-6 min-w-0" aria-label={t.title}>
      <h2 className="font-stamp text-lg sm:text-xl">{t.title}</h2>
      <div className="mt-4">
        <ToneStaff hanzi={EXAMPLE.hanzi} size="compact" flagged={wrong ? EXAMPLE.index : undefined} />
      </div>
      <div className="relative mt-4">
        <VoiceInk strokes={strokes} label={t.line} className="h-28 sm:h-32" />
        {seconds > 0 && (
          <span
            className={cn("absolute inset-y-0", wrong ? "bg-signal-600/10" : "bg-success/10")}
            style={{ left: `${(from / seconds) * 100}%`, width: `${((to - from) / seconds) * 100}%` }}
            aria-hidden
          />
        )}
      </div>
      <p role="status" className={cn("mt-4 flex items-start gap-2 font-semibold min-h-[3em]", wrong ? "text-signal-600" : "text-success")}>
        <Mark className="h-5 w-5 shrink-0 mt-0.5" aria-hidden />
        <span>{wrong ? t.wrong : t.right}</span>
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {KINDS.map((k) => {
          const on = playing && k === kind;
          const Icon = on ? Pause : Play;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={k === kind}
              onClick={() => play(k)}
              className={cn(
                "flex items-center justify-center gap-2 min-h-12 px-2 py-2 border text-sm sm:text-base font-semibold leading-tight transition-colors",
                k === kind ? "bg-fg text-bg border-fg" : "border-line hover:border-fg/40"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              {k === "wrong" ? t.playWrong : t.playRight}
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-sm text-fg/60 leading-relaxed">{t.source}</p>
      <audio
        ref={audio}
        src={EXAMPLE.wrong.url}
        preload="metadata"
        onLoadedMetadata={(e) => setSeconds(e.currentTarget.duration)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
    </section>
  );
}
