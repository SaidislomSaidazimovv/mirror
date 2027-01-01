import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Camera, CheckCircle2, ArrowRight, Play, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MouthView } from "@/components/MouthView";
import { OpeningTrace } from "@/components/OpeningTrace";
import { MatchScore } from "@/components/MatchScore";
import { isRight, VoiceBar, type Answer } from "@/components/VoiceBar";
import { SyntheticAvatar } from "@/components/SyntheticAvatar";
import { useSession } from "@/store/session";
import { useActiveSentence } from "@/lib/activeSentence";
import { useLipTracker } from "@/hooks/useLipTracker";
import { useVoiceCheck } from "@/hooks/useVoiceCheck";
import { mouthSteps } from "@/lib/mouth";
import { mouthMoved } from "@/lib/movementMatch";
import { outcomeOf } from "@/lib/outcome";
import { buildVisemeTrack, jawOpenAt, syllableTrack, trackDuration } from "@/lib/pinyinToVisemes";
import { playSlices } from "@/lib/playSlice";
import { toSyllables, type Syllable } from "@/lib/pronunciation";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";

// Avatar3DViseme pulls in three.js (~200KB gzipped). Lazy-load so the
// other stages don't pay the bundle cost. If the chunk fails to load
// (offline, CDN issue) Suspense's error boundary upstream + the
// webgl2-support check below both fall back to the 2D SyntheticAvatar.
const Avatar3DViseme = lazy(() => import("@/components/Avatar3DViseme"));

function supportsWebGL2(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return !!canvas.getContext("webgl2");
  } catch {
    return false;
  }
}

/** Seconds one syllable takes when it is shown slowly. */
const SLOW = 1.8;

/** Shown until the 3D head is there. */
function ModelLoading() {
  const t = useT();
  return (
    <div className="absolute inset-0 grid place-items-center" role="status" aria-label={t.mirror.loadingModel}>
      <Loader2 className="h-6 w-6 text-fg/40 animate-spin" strokeWidth={1.5} />
    </div>
  );
}

/** Where to begin when no recording has shown a weak syllable: the first one
 *  with a sound that many languages lack. */
function firstHard(syllables: Syllable[]): number {
  return Math.max(0, syllables.findIndex((s) => /^(zh|ch|sh|r|j|q|x)$/.test(s.initial) || /^[üv]/.test(s.final)));
}

interface Props {
  onDone: () => void;
  onSkip: () => void;
  /** Opened straight from the first screen, without a recording. */
  standalone?: boolean;
}

/**
 * Webcam + real MediaPipe Face Landmarker lip overlay.
 *
 * Flow:
 *   1. Acquire webcam stream.
 *   2. Lazily load the MediaPipe Tasks-Vision face landmarker (WebGL).
 *   3. Per frame: detect 468 face landmarks, extract the lip outline,
 *      and draw it on a canvas overlaid on the video element.
 *   4. Score how closely the mouth follows the avatar's movement.
 *   5. If the learner turns the microphone on, check on this device what was
 *      said. A mouth that moves without a voice is never called matched.
 *
 * One syllable at a time, slowly, the weakest first; the whole sentence at
 * speaking pace is one press away. What a camera cannot see, the tongue, is
 * drawn from the side in step with the avatar.
 *
 * If the model fails to load (offline, no WebGL), the stage degrades
 * to a static SVG target and a "model unavailable" badge — the loop
 * still completes via the Skip button.
 */
export function MirrorStage({ onDone, onSkip, standalone = false }: Props) {
  const sentence = useActiveSentence();
  const setPeakMirrorAlignmentPct = useSession((s) => s.setPeakMirrorAlignmentPct);
  const peakSoFar = useSession((s) => s.peakMirrorAlignmentPct);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const t = useT();
  const [status, setStatus] = useState<"loading" | "ready" | "denied">("loading");
  const [matched, setMatched] = useState(false);
  // v02 §6.7 lock beat — single 180ms flash when match crosses 95%.
  const [lockBeat, setLockBeat] = useState(false);

  // 3D viseme path is the primary target. We detect WebGL2 once at
  // mount; without it (old browsers, GPU blacklists, headless test
  // runners) we drop straight to the 2D SyntheticAvatar. The 3D
  // component itself also catches `webglcontextlost` and signals
  // back, but that path is just for runtime crashes.
  const has3D = useMemo(() => supportsWebGL2(), []);

  // The score follows the same track the 3D avatar plays, so it cannot be
  // earned by holding one pose. The 2D drawing has its own timing: no score.
  const syllables = useMemo(() => toSyllables(sentence.hanzi), [sentence.hanzi]);
  const tones = useSession((s) => s.tones);
  const mismatch = useSession((s) => s.mismatch);
  const golden = useSession((s) => s.golden);
  // Null is the whole sentence.
  const [focus, setFocus] = useState<number | null>(() => {
    const at = (standalone ? undefined : outcomeOf(mismatch, tones).index) ?? firstHard(syllables);
    return syllables[at] && mouthSteps(syllables[at]).length ? at : null;
  });
  const syllable = focus === null ? null : syllables[focus];
  const track = useMemo(
    () => (syllable ? syllableTrack(syllable, SLOW) : buildVisemeTrack(sentence.hanzi)),
    [syllable, sentence.hanzi]
  );
  const targetAt = (t: number) => (has3D ? jawOpenAt(track, t) : 0);
  const windowSec = Math.max(3, trackDuration(track));
  const tracker = useLipTracker({ targetAt, windowSec });

  const { samples } = tracker;
  const show = (at: number | null) => {
    setFocus(at);
    // What was copied before says nothing about the new movement.
    samples.current = [];
    setMatched(false);
    setAnswer(null);
    saidAt.current = -Infinity;
  };

  const [answer, setAnswer] = useState<Answer | null>(null);
  const moved = useRef<boolean | null>(null);
  /** When a voice last ended, and when the last right answer did, in seconds. */
  const [voiceAt, setVoiceAt] = useState(-Infinity);
  const saidAt = useRef(-Infinity);
  const ended = useRef(-Infinity);
  const voice = useVoiceCheck({
    hanzi: sentence.hanzi,
    index: focus,
    longest: syllable ? 3 : 2 + syllables.length,
    onVoice: (from, to) => {
      moved.current = mouthMoved(samples.current, from, to);
      ended.current = to;
      setVoiceAt(to);
    },
    onSaid: (said) => {
      const heard = { said, moved: moved.current };
      if (isRight(heard)) saidAt.current = ended.current;
      setAnswer(heard);
    },
  });
  /** The movement being scored was made together with the right words. */
  const spoken = () => performance.now() / 1000 - saidAt.current < windowSec;

  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    stripRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [focus]);

  // The model voice, once it has been made: this syllable cut out of it.
  const report = tones && typeof tones !== "string" ? tones : null;
  const span = focus === null ? (report?.model ? ([0, report.model.seconds] as [number, number]) : null) : report?.results[focus]?.model;
  const listen =
    golden && span
      ? () => {
          voice.mute(span[1] - span[0] + 1); // before the length is known for certain
          void playSlices([{ url: golden.url, span }]).then(voice.mute, () => voice.mute(0));
        }
      : null;

  const displayedAlignment = Math.round(tracker.alignment);

  // onDone is wired straight to the user's button click — no auto-
  // advance, so no need to keep a ref to it.

  // 1. Acquire webcam. We send the desktop landscape constraint as
  // a non-strict hint via `ideal` so mobile front cameras — which
  // are typically locked to portrait — don't refuse the request
  // outright. Without `ideal:` some Androids return OverconstrainedError
  // for "width: 720, height: 540" because their native sensor is 9:16.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 720 },
            height: { ideal: 540 },
            facingMode: "user",
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          tracker.attach(videoRef.current);
        }
        setStatus("ready");
      } catch {
        setStatus("denied");
      }
    })();
    return () => {
      cancelled = true;
      tracker.detach();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Draw lip overlay each time the tracker emits a frame.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const frame = tracker.frame;
    if (!frame) return;

    // Landmarks come back normalized to the FULL native video frame
    // (e.g. 720×540). The <video> uses object-cover inside a square
    // container, which scales it up until the smaller dimension fills
    // and crops the larger. We have to undo that crop or the lip
    // outline drifts off the actual mouth as the camera aspect ratio
    // diverges from the container. On top of that the video has
    // scale-x-[-1] applied so the user sees themselves mirrored —
    // we apply the same flip to keep the overlay locked to the lips.
    const video = videoRef.current;
    const vw = video?.videoWidth ?? 0;
    const vh = video?.videoHeight ?? 0;
    const videoAspect = vw > 0 && vh > 0 ? vw / vh : 1;
    const containerAspect = h > 0 ? w / h : 1;

    // Compute the visible (uncropped) sub-rect of the native video:
    //   visibleNativeW, visibleNativeH ∈ (0, 1]
    //   cropX, cropY = offset of that visible rect inside the native frame.
    let visibleNativeW = 1;
    let visibleNativeH = 1;
    let cropX = 0;
    let cropY = 0;
    if (videoAspect > containerAspect) {
      // Video wider than container — sides are clipped.
      visibleNativeW = containerAspect / videoAspect;
      cropX = (1 - visibleNativeW) / 2;
    } else if (videoAspect < containerAspect) {
      // Video taller — top/bottom clipped.
      visibleNativeH = videoAspect / containerAspect;
      cropY = (1 - visibleNativeH) / 2;
    }

    const tx = (n: { x: number; y: number }) => {
      // Move landmark from native-frame coords (0..1) to visible-rect
      // coords (0..1) by subtracting the crop and scaling to the
      // visible window.
      const visX = (n.x - cropX) / visibleNativeW;
      const visY = (n.y - cropY) / visibleNativeH;
      // Mirror X to match the scale-x-[-1] flip applied to the video.
      return { x: (1 - visX) * w, y: visY * h };
    };

    // Drawn for a card 400 px wide; finer on a phone.
    const fine = Math.min(1, w / 400);
    const drawPoly = (
      pts: { x: number; y: number }[],
      stroke: string,
      lineWidth = 1.5,
      fill?: string,
      closed = true
    ) => {
      if (pts.length === 0) return;
      ctx.beginPath();
      const first = tx(pts[0]);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < pts.length; i++) {
        const p = tx(pts[i]);
        ctx.lineTo(p.x, p.y);
      }
      if (closed) ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      ctx.lineWidth = lineWidth * fine;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    };

    const drawDots = (
      pts: { x: number; y: number }[],
      color: string,
      radius = 1.5
    ) => {
      ctx.fillStyle = color;
      for (const p of pts) {
        const t = tx(p);
        ctx.beginPath();
        ctx.arc(t.x, t.y, radius * fine, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    // Layer 1 — All 468 landmarks as soft gray dots so the live side
    // matches the synthetic avatar's "instrument" feel instead of
    // showing only sparse lip lines on the user's face.
    drawDots(frame.all, "rgba(10, 10, 10, 0.55)", 1.4);

    // Layer 2 — Feature outlines. Face oval first (faint), then eyes
    // and brows in fg-primary, nose centerline, and finally the gold/
    // red lip lines so the mouth still leads the eye.
    drawPoly(frame.faceOval, "rgba(10, 10, 10, 0.55)", 1.2);
    drawPoly(frame.leftEye, "rgba(10, 10, 10, 0.85)", 1.5);
    drawPoly(frame.rightEye, "rgba(10, 10, 10, 0.85)", 1.5);
    drawPoly(frame.leftBrow, "rgba(10, 10, 10, 0.75)", 1.5, undefined, false);
    drawPoly(frame.rightBrow, "rgba(10, 10, 10, 0.75)", 1.5, undefined, false);
    drawPoly(frame.nose, "rgba(10, 10, 10, 0.55)", 1.2, undefined, false);

    // v02 §5.2 — gold #C8932E (outer lip) + signal red #E5484D (inner).
    drawPoly(frame.outer, "#C8932E", 2, "rgba(200, 147, 46, 0.20)");
    drawPoly(frame.inner, "#E5484D", 2, "rgba(229, 72, 77, 0.08)");
  }, [tracker.frame]);

  // 3. Matched means the mouth followed while the right words were said.
  // Without 3D there is no movement score, so the voice alone decides.
  useEffect(() => {
    if ((displayedAlignment >= 75 || !has3D) && spoken()) setMatched(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedAlignment, answer]);

  // 3b. The best score so far goes into the RESOLVED report. Each score
  // already covers a whole pass of the sentence, so one lucky frame cannot
  // set it.
  useEffect(() => {
    if (tracker.frame && has3D && spoken() && tracker.alignment > (peakSoFar ?? -1)) {
      setPeakMirrorAlignmentPct(tracker.alignment);
    }
    // peakSoFar is updated by this same effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracker.alignment, !!tracker.frame, answer]);

  // MIRROR stage: no auto-advance. User watches the synthetic avatar
  // mouth the sentence, mimics it on the right, and clicks "Lock in
  // match" (or presses Enter) when satisfied. Earlier builds auto-
  // advanced after ≥95% match held 1s per v02 §6.7 — removed by
  // user request for full manual control. The lock beat stays — it
  // now fires off the raw alignment, so users who genuinely cross
  // 95% get the gold pulse.

  // Lock beat — fire a single 180ms flash the first time we cross 95%.
  const crossed95Ref = useRef(false);
  useEffect(() => {
    if (crossed95Ref.current) return;
    if (displayedAlignment >= 90 && spoken()) {
      crossed95Ref.current = true;
      setLockBeat(true);
      const t = window.setTimeout(() => setLockBeat(false), 180);
      return () => window.clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedAlignment, answer]);

  return (
    <div className="container py-6 sm:py-8">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between gap-3 mb-3">
          {listen ? (
            <Button data-own-keys variant="gold" size="sm" onClick={listen}>
              <Play className="h-4 w-4" /> {t.mouth.listen}
            </Button>
          ) : (
            <Badge variant="gold">{t.mirror.badge}</Badge>
          )}
          <Button variant="ghost" size="sm" onClick={onSkip}>
            <X className="h-4 w-4" /> {standalone ? t.mirror.close : t.mirror.skip}
          </Button>
        </div>

        <div ref={stripRef} data-own-keys className="flex items-stretch gap-2 mb-4 overflow-x-auto pb-1" role="group" aria-label={sentence.hanzi}>
          {syllables.map((q, i) => (
            <button
              key={i}
              type="button"
              aria-pressed={i === focus}
              onClick={() => show(i)}
              disabled={!mouthSteps(q).length}
              className={cn(
                "shrink-0 min-w-12 px-2 py-1.5 border text-center transition-colors",
                i === focus ? "border-fg bg-fg text-bg" : "border-line hover:border-fg/40"
              )}
            >
              <span className="block font-cjk text-xl leading-tight">{q.char}</span>
              <span className={cn("block font-data text-xs", i === focus ? "text-bg/70" : "text-fg/60")}>{q.pinyin}</span>
            </button>
          ))}
          <button
            type="button"
            aria-pressed={focus === null}
            onClick={() => show(null)}
            className={cn(
              "shrink-0 px-4 border text-sm transition-colors",
              focus === null ? "border-fg bg-fg text-bg" : "border-line text-fg/70 hover:border-fg/40"
            )}
          >
            {t.mouth.whole}
          </button>
        </div>

        {status !== "denied" && (
          <VoiceBar
            voice={voice}
            answer={answer}
            syllables={syllables}
            focus={focus}
            hint={displayedAlignment >= 75 && performance.now() / 1000 - voiceAt > windowSec}
          />
        )}

        {/* The model and the camera stay side by side at every width, so that
            both mouths are in sight at once. */}
        <div className={cn("grid grid-cols-2 gap-3 sm:gap-6 mb-6", syllable && "lg:grid-cols-3")}>
          {/* LEFT — YOUR AVATAR */}
          <div className="flex flex-col items-center gap-2 min-w-0">
            <div
              className={cn(
                "relative w-full aspect-[4/5] sm:aspect-square clinical-card overflow-hidden transition-shadow duration-200 ease-out",
                lockBeat &&
                  "ring-2 ring-gold shadow-[0_0_32px_rgba(200,147,46,0.4)]"
              )}
            >
              {has3D ? (
                <Suspense fallback={<ModelLoading />}>
                  <Avatar3DViseme
                    track={track}
                    loading={<ModelLoading />}
                    speaking
                    className="w-full h-full block"
                  />
                </Suspense>
              ) : (
                <SyntheticAvatar speaking sentenceId={sentence.id} />
              )}
            </div>
            <div className="text-sm text-center text-fg/60">
              {has3D ? t.mirror.modelFollow : t.mirror.model}
            </div>
          </div>

          {/* RIGHT — YOUR FACE (live tracking) */}
          <div className="flex flex-col items-center gap-2 min-w-0">
            <div
              className={cn(
                "relative w-full aspect-[4/5] sm:aspect-square clinical-card overflow-hidden transition-shadow duration-200 ease-out",
                lockBeat &&
                  "ring-2 ring-gold shadow-[0_0_32px_rgba(200,147,46,0.4)]"
              )}
            >
              {status === "loading" && (
                <div className="absolute inset-0 grid place-items-center font-data text-micro uppercase tracking-[0.22em] text-fg/60 z-10">
                  <span className="flex items-center gap-2">
                    <Camera className="h-4 w-4" /> {t.mirror.requesting}
                  </span>
                </div>
              )}
              {/* MediaPipe model warm-up state — webcam is alive but the
                  468-point landmarker is still streaming WASM + .task
                  bytes from Google's CDN. Without this overlay the user
                  sees their bare face for 2-4s and assumes the demo
                  hung. */}
              {status === "ready" && !tracker.ready && !tracker.error && (
                <div className="absolute inset-0 z-10 grid place-items-center bg-black/30 backdrop-blur-[2px]">
                  <div className="bg-surface/90 px-4 py-3 rounded-md shadow-2 flex items-center gap-3">
                    <Loader2 className="h-4 w-4 text-fg animate-spin" strokeWidth={1.5} />
                    <div>
                      <div className="font-stamp text-sm leading-tight">
                        {t.mirror.loading}
                      </div>
                    </div>
                  </div>
                </div>
              )}
              {status === "denied" && (
                <div className="absolute inset-0 grid place-items-center p-6 text-center z-10">
                  <div>
                    <div className="font-stamp text-xl mb-2">{t.mirror.denied}</div>
                    <p className="font-data text-xs text-fg/50 mb-4 uppercase tracking-[0.18em]">
                      {t.mirror.deniedBody}
                    </p>
                    <Button variant="outline" size="sm" onClick={onSkip}>
                      {t.mirror.without}
                    </Button>
                  </div>
                </div>
              )}
              <video
                ref={videoRef}
                className={cn(
                  "w-full h-full object-cover transform scale-x-[-1]",
                  status === "loading" || status === "denied" ? "opacity-0" : "opacity-100"
                )}
                playsInline
                muted
              />
              <canvas
                ref={canvasRef}
                className="absolute inset-0 w-full h-full pointer-events-none"
              />
              {tracker.error && (
                <div className="absolute top-3 left-3 right-3 z-20">
                  <Badge variant="signal" className="bg-surface">
                    <X className="h-3 w-3" /> {t.mirror.offline}
                  </Badge>
                </div>
              )}
              <div className="absolute bottom-0 inset-x-0 h-1 bg-fg/10">
                <div
                  className="h-full bg-gold transition-[width] duration-200"
                  style={{ width: `${displayedAlignment}%` }}
                />
              </div>
            </div>
            <div className="text-sm text-center text-fg/60">
              {tracker.ready && !tracker.frame ? t.mirror.notFound : t.mirror.you}
            </div>
          </div>

          {syllable && (
            <div className="col-span-2 lg:col-span-1">
              <MouthView syllable={syllable} seconds={SLOW} pause={trackDuration(track) - SLOW} />
            </div>
          )}
        </div>

        {/* Hero match score — large mono number, counts up smoothly,
            turns success-green at ≥90 with a soft glow. The displayed
            value is the raw alignment from the tracker; there is no
            multiplier behind it. */}
        <div className={cn("mb-6", has3D ? "grid sm:grid-cols-[auto_minmax(0,1fr)] gap-x-10 gap-y-4 items-center" : "flex justify-center")}>
          {has3D ? (
            <>
              <MatchScore value={displayedAlignment} />
              <OpeningTrace samples={tracker.samples} targetAt={targetAt} windowSec={windowSec} />
            </>
          ) : (
            <p className="text-sm text-fg/60">
              {t.mirror.no3d}
            </p>
          )}
        </div>

        <div className="flex justify-center">
          <Button
            variant={matched ? "gold" : "outline"}
            size="lg"
            onClick={onDone}
          >
            {matched ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                {t.mirror.matched}
              </>
            ) : (
              <>
                {t.mirror.lock} <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
