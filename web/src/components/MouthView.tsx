import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useT } from "@/i18n";
import { mixPose, mouthSteps, REST, stepStarts, type Pose } from "@/lib/mouth";
import type { Syllable } from "@/lib/pronunciation";
import { cn } from "@/lib/utils";

const n = (v: number) => v.toFixed(1);

/** A smooth line through points. */
function curve(p: [number, number][]): string {
  let d = `${n(p[0][0])} ${n(p[0][1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, e] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]];
    d += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`;
  }
  return d;
}

function shapes({ tongue, jaw: j, gap, round, nasal, bite }: Pose) {
  const [tip] = tongue;
  const out = round * 13;
  // The lower lip rides on the jaw, but shuts the mouth or meets the teeth on its own.
  const low = 182 + gap - bite * 6;
  const back = bite * 14;
  // The soft palate: raised against the back wall, or hanging open to the nose.
  const veil = [317 - nasal * 33, 146 + nasal * 46];
  // The underside of the tongue, from the floor of the mouth to behind the tip.
  const floor: [number, number] = [154, 258 + j];
  const under: [number, number] = [tip[0] + 20, tip[1] + 27];
  const outline: [number, number][] = [
    floor,
    [(floor[0] + under[0]) / 2 + 6, (floor[1] + under[1]) / 2],
    under,
    [tip[0] + 3, tip[1] + 11],
    ...tongue,
  ];
  return {
    head:
      `M232 -6C176 -4 136 18 127 50C123 66 126 74 119 86C108 104 86 118 79 131C76 141 90 147 106 148C109 152 108 157 107 161` +
      `L112 ${n(214 + j)}C104 ${n(221 + j)} 112 ${n(228 + j)} 109 ${n(238 + j)}C105 ${n(254 + j)} 118 ${n(272 + j)} 146 ${n(276 + j * 0.8)}C184 ${n(282 + j * 0.5)} 216 292 226 312L230 346L420 346L420 -6Z`,
    // Mouth and throat as one open space; the tongue is laid over it.
    space:
      `M112 176L122 162C130 150 136 158 142 150C152 136 172 128 200 126C224 125 244 ${n(128 + nasal * 2)} 262 ${n(133 + nasal * 9)}` +
      `C${n(286 - nasal * 8)} ${n(138 + nasal * 20)} ${n(300 - nasal * 20)} ${n(146 + nasal * 30)} ${n(veil[0])} ${n(veil[1])}` +
      `C${n(306 - nasal * 8)} ${n(132 + nasal * 34)} ${n(304 - nasal * 4)} 126 296 112L306 96C318 104 318 230 318 346L286 346` +
      `C288 310 262 288 214 ${n(276 + j * 0.4)}C168 ${n(268 + j)} 134 ${n(250 + j)} 128 ${n(214 + j)}L112 ${n(low + 8)}Z`,
    nose: "M96 145C104 128 126 112 156 102C200 90 270 80 306 96L297 116C262 108 214 110 176 114C150 118 132 132 122 145Z",
    tongue: `M${curve(outline)}C290 290 288 320 284 346L236 346C236 306 206 ${n(282 + j * 0.4)} ${n(floor[0])} ${n(floor[1])}Z`,
    surface: `M${curve(tongue)}`,
    /** Clears the outline where the lips are apart. */
    opening: `M80 178H122V${n(low + 9)}H80Z`,
    upperTeeth: "M119 158C118 170 121 180 124 185C129 180 132 168 131 156Z",
    lowerTeeth: `M120 ${n(220 + j)}C120 ${n(208 + j)} 122 ${n(200 + j)} 125 ${n(196 + j)}C130 ${n(200 + j)} 132 ${n(210 + j)} 132 ${n(220 + j)}Z`,
    upperLip: `M107 158C${n(100 - out)} 162 ${n(89 - out)} 168 ${n(90 - out)} 175C${n(92 - out)} 182 ${n(106 - out)} 183 116 178L118 162Z`,
    lowerLip: `M${n(118 + back)} ${n(low + 6)}C${n(108 - out + back)} ${n(low - 2)} ${n(94 - out + back)} ${n(low)} ${n(92 - out + back)} ${n(low + 9)}C${n(92 - out + back * 0.6)} ${n(low + 19)} 104 ${n(212 + j)} 112 ${n(216 + j)}L120 ${n(210 + j)}Z`,
    mouth: [88 - out, 182 + Math.min(gap, 14) / 2] as const,
  };
}

const PUFF = ["M0 0C-18 -3 -36 -12 -50 -21", "M0 2C-20 2 -40 2 -58 2", "M0 4C-18 7 -36 16 -50 25"];
const HISS = ["M0 0C-18 0 -34 -4 -48 -8", "M0 4C-18 5 -34 9 -48 13"];
const NOSE = ["M88 152C82 162 72 168 60 170", "M96 154C92 168 84 178 72 184"];

/**
 * The syllable from the side: where the tongue is, what the lips do and how
 * the air leaves, sound after sound, in step with the 3D head.
 */
export function MouthView({ syllable, seconds, pause }: { syllable: Syllable; seconds: number; pause: number }) {
  const t = useT();
  const steps = useMemo(() => mouthSteps(syllable), [syllable]);
  const [held, setHeld] = useState<number | null>(null);
  const [auto, setAuto] = useState(0);
  const [shown, setShown] = useState<Pose>(REST);
  const poseRef = useRef<Pose>(REST);
  useEffect(() => setHeld(null), [syllable]);

  const starts = useMemo(
    () => stepStarts(steps, syllable),
    [steps, syllable]
  );
  useEffect(() => {
    if (!steps.length) return;
    // Someone who asked for less motion chooses the sounds by hand.
    if (held === null && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setHeld(0);
    let raf = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const at = ((now / 1000) % (seconds + pause)) / seconds;
      const i = held ?? (at >= 1 ? steps.length - 1 : Math.max(0, starts.filter((s) => s <= at).length - 1));
      const goal = held === null && at >= 1 ? REST : steps[i].pose;
      const k = 1 - Math.exp(-(now - last) / 70);
      last = now;
      const next = mixPose(poseRef.current, goal, k);
      const moving = next.tongue.some(([x, y], q) => Math.abs(x - poseRef.current.tongue[q][0]) + Math.abs(y - poseRef.current.tongue[q][1]) > 0.02) ||
        Math.abs(next.gap - poseRef.current.gap) > 0.02;
      poseRef.current = next;
      if (moving) setShown(next);
      setAuto(i);
      if (held === null || moving) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [steps, starts, seconds, pause, held]);

  if (!steps.length) return null;
  const at = Math.min(held ?? auto, steps.length - 1);
  const step = steps[at];
  const s = shapes(shown);
  const cue = t.mouth.cues[step.cue] ?? t.diagnosis.initials[step.cue];

  return (
    <figure data-own-keys className="clinical-card overflow-hidden flex flex-col">
      <figcaption className="flex items-center justify-between gap-3 pl-4 pr-2 py-2">
        <div className="flex gap-2" role="group" aria-label={syllable.pinyin}>
          {steps.map((q, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={i === at}
              onClick={() => setHeld(i)}
              className={cn(
                "h-11 min-w-11 px-3 border font-data text-base transition-colors",
                i === at ? "bg-fg text-bg border-fg" : "border-line text-fg/70 hover:border-fg/40"
              )}
            >
              {q.letters}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setHeld(held === null ? at : null)}
          aria-label={held === null ? t.mouth.stop : t.mouth.play}
          className="grid place-items-center w-11 h-11 text-fg/60 hover:text-fg"
        >
          {held === null ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
      </figcaption>

      <svg viewBox="14 60 336 240" className="block w-full" role="img" aria-label={`${t.mouth.title}: ${syllable.pinyin}, ${step.letters}. ${cue}`}>
        <path d={s.head} fill="#F1EFE8" stroke="#0A0A0A" strokeOpacity="0.55" strokeWidth="1.6" />
        <g fill="none" stroke="#0A0A0A" strokeOpacity="0.45" strokeWidth="3.2" strokeLinejoin="round">
          <path d={`${s.nose}${s.space}`} />
        </g>
        <path d={s.nose} fill="#FFFFFF" />
        <path d={s.space} fill="#FFFFFF" />
        <path d={s.opening} fill="#FFFFFF" />
        <path d={s.lowerTeeth} fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="1.4" />
        <path d={s.tongue} fill="#F2B8B5" />
        <path d={s.surface} fill="none" stroke="#C72E33" strokeWidth="4" strokeLinecap="round" />
        <path d={s.upperTeeth} fill="#FFFFFF" stroke="#0A0A0A" strokeWidth="1.4" />
        <path d={s.upperLip} fill="#E7A29E" stroke="#0A0A0A" strokeOpacity="0.55" strokeWidth="1.4" />
        <path d={s.lowerLip} fill="#E7A29E" stroke="#0A0A0A" strokeOpacity="0.55" strokeWidth="1.4" />
        {step.touch && <circle cx={step.touch[0]} cy={step.touch[1]} r="11" fill="none" stroke="#C8932E" strokeWidth="3" />}
        <g fill="none" stroke="#C8932E" strokeLinecap="round" strokeWidth={step.air === "puff" ? 4.5 : 3}>
          {step.air === "nose"
            ? NOSE.map((d) => <path key={d} d={d} className="mouth-air" pathLength={100} />)
            : (step.air === "puff" ? PUFF : step.air === "hiss" ? HISS : []).map((d) => (
                <path key={d} d={d} className="mouth-air" pathLength={100} transform={`translate(${n(s.mouth[0] - 4)} ${n(s.mouth[1])})`} />
              ))}
        </g>
        <g className="font-sans" fontSize="13" fill="#0A0A0A" fillOpacity="0.65">
          <text x="206" y="82" textAnchor="middle">{t.mouth.palate}</text>
          <path d="M206 88V118" stroke="#0A0A0A" strokeOpacity="0.4" />
          <text x="196" y="240" fill="#8E1F23" fillOpacity="1">{t.mouth.tongue}</text>
        </g>
      </svg>

      <div className="border-t border-line p-4">
        <p className="text-sm leading-relaxed min-h-[3.3em]">{cue}</p>
      </div>
    </figure>
  );
}
