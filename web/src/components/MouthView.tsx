import { useEffect, useId, useMemo, useRef, useState } from "react";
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
  const veil = [316 - nasal * 32, 146 + nasal * 46];
  // The tongue grows out of the floor of the mouth, close behind the lower teeth.
  const floor: [number, number] = [Math.max(150, tip[0] + 6), 254 + j];
  const under: [number, number] = [tip[0] + 15, tip[1] + Math.min(25, (floor[1] - tip[1]) * 0.5)];
  const outline: [number, number][] = [
    floor,
    [(floor[0] + under[0]) / 2 + 2, (floor[1] + under[1]) / 2],
    under,
    [tip[0] + 2, tip[1] + 12],
    [tip[0] - 1, tip[1] + 4],
    ...tongue,
  ];
  return {
    face:
      "M146 -20C136 4 120 18 121 40C122 58 114 74 104 92C96 106 84 116 82 127C81 138 92 144 104 146C108 149 108 154 106 160" +
      `L112 ${n(214 + j)}C105 ${n(221 + j)} 111 ${n(228 + j)} 106 ${n(238 + j)}C98 ${n(260 + j)} 112 ${n(288 + j)} 146 ${n(292 + j * 0.8)}` +
      `C178 ${n(296 + j * 0.5)} 196 306 202 326L206 360L420 360L420 -20Z`,
    // Mouth and throat as one hollow; the tongue is laid into it.
    hollow:
      `M112 176L122 162C130 150 136 158 142 150C152 136 172 128 200 126C224 125 244 ${n(128 + nasal * 2)} 262 ${n(133 + nasal * 9)}` +
      `C${n(286 - nasal * 8)} ${n(138 + nasal * 20)} ${n(300 - nasal * 20)} ${n(146 + nasal * 30)} ${n(veil[0])} ${n(veil[1])}` +
      `C${n(306 - nasal * 8)} ${n(132 + nasal * 34)} ${n(304 - nasal * 4)} 126 296 112L306 96C318 104 318 230 318 360L280 360` +
      `C288 310 262 288 214 ${n(274 + j * 0.4)}C168 ${n(266 + j)} 134 ${n(250 + j)} 128 ${n(214 + j)}L112 ${n(low + 8)}Z`,
    nose: "M94 144C104 126 126 111 156 102C200 90 270 80 306 96L297 116C262 108 214 110 176 114C150 118 130 130 120 144Z",
    /** Between the lips, where the mouth opens to the outside. */
    opening: `M${n(100 - out)} 178H124V${n(low + 9)}H${n(100 - out)}Z`,
    tongue: `M${curve(outline)}C288 290 286 320 282 360L238 360C240 312 ${n(floor[0] + 46)} ${n(276 + j * 0.5)} ${n(floor[0])} ${n(floor[1])}Z`,
    surface: `M${curve(tongue)}`,
    upperGum: "M111 160C114 148 136 146 142 151C138 160 134 163 131 166L118 168Z",
    upperTooth: "M117 162C116 174 118 186 122 189C128 188 133 174 133 161C128 156 121 157 117 162Z",
    lowerGum: `M112 ${n(224 + j)}C114 ${n(212 + j)} 132 ${n(210 + j)} 135 ${n(218 + j)}C138 ${n(232 + j)} 134 ${n(240 + j)} 126 ${n(240 + j)}Z`,
    lowerTooth: `M117 ${n(219 + j)}C117 ${n(208 + j)} 119 ${n(198 + j)} 123 ${n(195 + j)}C129 ${n(198 + j)} 132 ${n(208 + j)} 132 ${n(219 + j)}C128 ${n(224 + j)} 121 ${n(224 + j)} 117 ${n(219 + j)}Z`,
    upperLip: `M107 152C${n(101 - out)} 158 ${n(85 - out)} 165 ${n(86 - out)} 174C${n(87 - out)} 183 ${n(104 - out)} 184 118 179L119 160Z`,
    lowerLip: `M${n(119 + back)} ${n(low + 6)}C${n(108 - out + back)} ${n(low - 2)} ${n(91 - out + back)} ${n(low - 1)} ${n(89 - out + back)} ${n(low + 9)}C${n(89 - out + back * 0.6)} ${n(low + 21)} 102 ${n(214 + j)} 110 ${n(220 + j)}L121 ${n(212 + j)}Z`,
    mouth: [84 - out, 182 + Math.min(gap, 14) / 2] as const,
  };
}

const PUFF = ["M0 -4C-14 -8 -28 -14 -40 -22", "M0 1H-50", "M0 6C-14 10 -28 16 -40 24"];
const HISS = ["M0 -2C-12 -8 -20 4 -32 -3S-46 -6 -52 -4", "M0 7C-12 1 -20 13 -32 6S-46 3 -52 5"];
/** From the throat, past the lowered soft palate, out of the nostrils. */
const NOSE = ["M302 214C306 170 308 128 296 106C262 98 206 99 166 109C134 118 116 130 104 148C98 162 88 174 74 182"];

/** Milliseconds: the way to a sound, and how long it is then held. */
const GO = 900;
const HOLD = 2100;

/**
 * The syllable from the side: where the tongue is, what the lips do and how
 * the air leaves. One sound at a time, moving there again and again from the
 * sound before it; or all of them, in step with the 3D head.
 */
export function MouthView({ syllable, seconds, pause }: { syllable: Syllable; seconds: number; pause: number }) {
  const t = useT();
  const shade = useId();
  const steps = useMemo(() => mouthSteps(syllable), [syllable]);
  // Null while the whole syllable is playing.
  const [held, setHeld] = useState<number | null>(0);
  const [auto, setAuto] = useState(0);
  const [arrived, setArrived] = useState(false);
  const [shown, setShown] = useState<Pose>(REST);
  const poseRef = useRef<Pose>(REST);
  useEffect(() => setHeld(0), [syllable]);

  const starts = useMemo(() => stepStarts(steps, syllable), [steps, syllable]);
  useEffect(() => {
    if (!steps.length) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const began = performance.now();
    let last = began;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      let goal: Pose;
      if (held !== null) {
        const from = steps[held - 1]?.pose ?? REST;
        const k = still ? 1 : Math.min(1, Math.max(0, ((now - began) % (GO + HOLD)) / GO));
        goal = mixPose(from, steps[held].pose, k * k * (3 - 2 * k));
        setArrived(k === 1);
      } else {
        const at = ((now / 1000) % (seconds + pause)) / seconds;
        const i = at >= 1 ? steps.length - 1 : Math.max(0, starts.filter((s) => s <= at).length - 1);
        goal = at >= 1 ? REST : steps[i].pose;
        setAuto(i);
        setArrived(at < 1);
      }
      const next = mixPose(poseRef.current, goal, still ? 1 : 1 - Math.exp(-(now - last) / 70));
      last = now;
      const moved = next.tongue.some(([x, y], q) => Math.abs(x - poseRef.current.tongue[q][0]) + Math.abs(y - poseRef.current.tongue[q][1]) > 0.02);
      const opened = Math.abs(next.gap - poseRef.current.gap) + Math.abs(next.nasal - poseRef.current.nasal) > 0.01;
      if (moved || opened) {
        poseRef.current = next;
        setShown(next);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [steps, starts, seconds, pause, held]);

  if (!steps.length) return null;
  const at = Math.min(held ?? auto, steps.length - 1);
  const step = steps[at];
  const s = shapes(shown);
  const cueOf = (cue: string) => t.mouth.cues[cue] ?? t.diagnosis.initials[cue];

  return (
    <figure data-own-keys className="clinical-card overflow-hidden flex flex-col">
      <figcaption className="p-4 pb-3">
        <div className="flex items-center gap-2" role="group" aria-label={syllable.pinyin}>
          {steps.map((q, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={i === at}
              onClick={() => setHeld(i)}
              className={cn(
                "h-11 min-w-11 px-3 border font-data text-lg transition-colors",
                i === at ? "bg-fg text-bg border-fg" : "border-line text-fg/70 hover:border-fg/40"
              )}
            >
              {q.letters}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={held === null}
            onClick={() => setHeld(held === null ? at : null)}
            aria-label={held === null ? t.mouth.stop : t.mouth.play}
            className="ml-auto grid place-items-center w-11 h-11 text-fg/60 hover:text-fg"
          >
            {held === null ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          </button>
        </div>
        {/* While the sounds run by there is no time to read about each. */}
        <p className="mt-3 text-base leading-snug min-h-[2.75em]">{held === null ? t.mouth.all(syllable.pinyin) : cueOf(step.cue)}</p>
      </figcaption>

      <svg
        viewBox="12 14 348 308"
        className="block w-full"
        role="img"
        aria-label={`${t.mouth.title}: ${syllable.pinyin}, ${step.letters}. ${cueOf(step.cue)}`}
      >
        <defs>
          <linearGradient id={`${shade}skin`} gradientUnits="userSpaceOnUse" x1="70" y1="60" x2="380" y2="220">
            <stop offset="0" stopColor="#F9DECB" />
            <stop offset="0.35" stopColor="#EFC4A9" />
            <stop offset="1" stopColor="#D99F82" />
          </linearGradient>
          <linearGradient id={`${shade}flesh`} gradientUnits="userSpaceOnUse" x1="190" y1="130" x2="230" y2="330">
            <stop offset="0" stopColor="#F29B97" />
            <stop offset="0.5" stopColor="#E07A78" />
            <stop offset="1" stopColor="#A94A4F" />
          </linearGradient>
          <linearGradient id={`${shade}lip`} gradientUnits="userSpaceOnUse" x1="80" y1="150" x2="124" y2="222">
            <stop offset="0" stopColor="#E88A82" />
            <stop offset="1" stopColor="#BC4B4C" />
          </linearGradient>
          <linearGradient id={`${shade}tooth`} gradientUnits="userSpaceOnUse" x1="115" y1="0" x2="134" y2="0">
            <stop offset="0" stopColor="#FFFFFF" />
            <stop offset="1" stopColor="#DDD5C8" />
          </linearGradient>
          {/* Above the soft palate the throat belongs to the nose. */}
          <linearGradient id={shade} gradientUnits="userSpaceOnUse" x1="0" y1="102" x2="0" y2="128">
            <stop offset="0" stopColor="#E3A596" />
            <stop offset="1" stopColor="#5B1D22" />
          </linearGradient>
        </defs>
        <path d={s.face} fill={`url(#${shade}skin)`} />
        <path d={s.hollow} fill="none" stroke="#D27F78" strokeWidth="7" strokeLinejoin="round" />
        <path d={s.hollow} fill={`url(#${shade})`} />
        <path d={s.nose} fill="#E3A596" />
        <path d={s.opening} fill="#5B1D22" />
        <path d={s.lowerGum} fill="#D27F78" />
        <path d={s.tongue} fill={`url(#${shade}flesh)`} />
        <path d={s.surface} fill="none" stroke="#C72E33" strokeWidth="5" strokeLinecap="round" />
        <path d={s.upperGum} fill="#D27F78" />
        <path d={s.upperTooth} fill={`url(#${shade}tooth)`} />
        <path d={s.lowerTooth} fill={`url(#${shade}tooth)`} />
        <path d={s.lowerLip} fill={`url(#${shade}lip)`} />
        <path d={s.upperLip} fill={`url(#${shade}lip)`} />
        {arrived && step.touch && <circle cx={step.touch[0]} cy={step.touch[1]} r="13" fill="#FFD84D" fillOpacity="0.35" stroke="#FFD84D" strokeWidth="4" />}
        {arrived && (
          <g fill="none" stroke="#1F6FD6" strokeLinecap="round" strokeWidth={step.air === "puff" ? 6 : 4}>
            {step.air === "nose"
              ? NOSE.map((d) => <path key={d} d={d} className="mouth-air" pathLength={200} />)
              : (step.air === "puff" ? PUFF : step.air === "hiss" ? HISS : []).map((d) => (
                  <path key={d} d={d} className="mouth-air" pathLength={60} transform={`translate(${n(s.mouth[0] - 5)} ${n(s.mouth[1])})`} />
                ))}
          </g>
        )}
        <g className="font-sans" fontSize="14" fontWeight="600">
          <text x="222" y="74" textAnchor="middle" fill="#7A4A38">{t.mouth.palate}</text>
          <path d="M222 80V122" stroke="#7A4A38" strokeWidth="1.5" />
          <text x="218" y="244" textAnchor="middle" fill="#6E1620" fontSize="17">{t.mouth.tongue}</text>
        </g>
      </svg>
    </figure>
  );
}
