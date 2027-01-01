import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { Listen, type Player } from "@/components/Listen";
import { MicError } from "@/components/MicError";
import { isRight, wordsFor, type Answer } from "@/components/VoiceBar";
import { VoiceInk } from "@/components/VoiceInk";
import { useVoiceCheck } from "@/hooks/useVoiceCheck";
import { useT } from "@/i18n";
import { lineOf } from "@/lib/ear";
import { GOLD } from "@/lib/ink";
import { contourFromUrl, type PitchPoint } from "@/lib/pitch";
import type { Syllable } from "@/lib/pronunciation";
import { cn } from "@/lib/utils";

/** Written out, so that the page need not load the dictionary. */
const WORD: Syllable[] = [{ char: "大", pinyin: "dà", initial: "d", final: "a", tone: 4, spoken: 4 }];
const MODEL = "/demo/tone/da4.wav";
/** Seconds the microphone waits for a voice, and the longest answer. */
const WAIT = 8;
const LONGEST = 2.5;
const DRAWN_MS = 700;

/**
 * One word, said before signing in. The sound is measured and judged on this
 * device as in front of the camera, and the microphone closes after the word.
 */
export function TryIt({ player, title, next }: { player: Player; title: string; /** Shown once there is an answer. */ next: ReactNode }) {
  const all = useT();
  const w = all.welcome.tryIt;
  const a = all.aloud;
  const section = useRef<HTMLElement>(null);
  const [model, setModel] = useState<PitchPoint[]>([]);
  const [yours, setYours] = useState<PitchPoint[]>([]);
  const [drawn, setDrawn] = useState(1);
  const [answer, setAnswer] = useState<Answer | null>(null);

  const voice = useVoiceCheck({
    hanzi: WORD[0].char,
    index: 0,
    longest: LONGEST,
    once: true,
    onVoice: () => undefined,
    // The line does not wait for the networks, which may still be on their way.
    onSound: (sound) => void lineOf(sound).then(setYours, () => undefined),
    onSaid: (said) => setAnswer({ said, moved: null }),
  });
  const { state, speaking, judging, stop } = voice;
  const on = state === "on";

  // Measured shortly before it is seen, not while the first film starts.
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        watch.disconnect();
        contourFromUrl(MODEL).then(setModel, () => undefined);
      },
      { rootMargin: "50%" }
    );
    if (section.current) watch.observe(section.current);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!yours.length || matchMedia("(prefers-reduced-motion: reduce)").matches) return setDrawn(1);
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const share = Math.min(1, Math.max(0, (now - start) / DRAWN_MS));
      setDrawn(share);
      if (share < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [yours]);

  useEffect(() => {
    if (!on || speaking) return;
    const timer = setTimeout(() => {
      stop();
      setAnswer({ said: "quiet", moved: null });
    }, WAIT * 1000);
    return () => clearTimeout(timer);
  }, [on, speaking, stop]);

  // The page's own voice is not the visitor's.
  const { playing, toggle } = player;
  useEffect(() => {
    if (playing) stop();
  }, [playing, stop]);

  const press = () => {
    if (on) return stop();
    if (playing) toggle(playing);
    setAnswer(null);
    setYours([]);
    void voice.start();
  };

  const said = answer && typeof answer.said !== "string" ? answer.said[0] : null;
  // The page promises to measure the tone, so a settled tone is told even where the "d" was not clear.
  const toneOnly = said?.sound === "unsure" && said.tone === "good";
  const right = toneOnly || (!!answer && isRight(answer));
  const line = on ? (speaking ? a.hearing : all.work.listening(WORD[0].pinyin)) : judging ? a.judging : toneOnly ? w.tone : answer ? wordsFor(all, answer, WORD, 0) : w.press;

  return (
    <section id="try" ref={section} aria-label={title} className="container py-16 sm:py-28 scroll-mt-4">
      <div className="grid gap-8 wide:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] wide:gap-16 wide:items-center">
        <div className="min-w-0">
          <h2 className="font-display font-semibold tracking-tightest leading-[1.04] text-[clamp(2.1rem,5vw,4.5rem)] [text-wrap:balance] [overflow-wrap:anywhere]">{title}</h2>
          <div className="mt-6 flex items-center gap-5 sm:gap-7">
            <span lang="zh" className="font-brush leading-none text-[clamp(5.5rem,13vw,10.5rem)]">{WORD[0].char}</span>
            <div className="min-w-0">
              <p className="text-2xl sm:text-3xl font-semibold">{WORD[0].pinyin}</p>
              <p className="mt-1 sm:text-lg">{all.welcome.tones.words[3]}</p>
              <Listen on={playing === MODEL} onClick={() => toggle(MODEL)} className="mt-3" />
            </div>
          </div>
        </div>

        <div className="min-w-0">
          <VoiceInk
            label={w.line}
            gap={0.3}
            className="h-44 sm:h-64"
            strokes={[
              { points: model, color: GOLD, weight: 1.7 },
              { points: yours, until: drawn },
            ]}
          />
          <p className="mt-2 flex gap-5 text-sm" aria-hidden>
            <span className="inline-flex items-center gap-2"><i className="h-1 w-5 bg-gold" />{all.common.model}</span>
            <span className="inline-flex items-center gap-2"><i className="h-1 w-5 bg-fg" />{all.common.you}</span>
          </p>

          <div className="mt-6 flex items-center gap-5 min-h-24">
            <button
              type="button"
              onClick={press}
              disabled={state === "opening" || judging}
              aria-label={on ? a.off : w.press}
              className={cn(
                "shrink-0 grid place-items-center w-20 h-20 rounded-full text-white transition-[background-color,transform] duration-150 active:scale-95 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-4 focus-visible:ring-offset-bg",
                on ? "bg-fg" : "bg-signal-deep"
              )}
            >
              {state === "opening" || judging ? (
                <Loader2 className="h-7 w-7 animate-spin" strokeWidth={1.5} aria-hidden />
              ) : on ? (
                <Square className="h-6 w-6" fill="currentColor" aria-hidden />
              ) : (
                <Mic className="h-8 w-8" strokeWidth={1.5} aria-hidden />
              )}
            </button>
            <div className="min-w-0">
              <p role="status" className={cn("text-xl sm:text-2xl font-semibold leading-snug", answer && !on && !judging && (right ? "text-success" : "text-signal-600"))}>
                {line}
              </p>
              <p className="mt-1 text-sm text-fg/70">{a.private}</p>
            </div>
          </div>
          {voice.fault && (
            <div className="mt-4">
              <MicError fault={voice.fault} />
            </div>
          )}
          {said && !on && !judging && <div className="mt-6">{next}</div>}
        </div>
      </div>
    </section>
  );
}
