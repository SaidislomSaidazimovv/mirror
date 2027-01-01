import { useEffect, useRef, useState } from "react";
import { Listen, type Player } from "@/components/Listen";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

/**
 * The first page's films, rendered by tools/landing-film from the lines
 * Mirror measured in public/demo/tone. A phone decodes a film with its
 * own hardware, so they run evenly where drawing in the page would stutter.
 */
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** The same question as the `wide` variant in index.css. */
const WIDE = "(min-width: 64rem) and (min-aspect-ratio: 5/4)";

/** The first is what every phone decodes in hardware, the second for browsers built without it. */
const Sources = ({ name }: { name: string }) => (
  <>
    <source src={`${name}.mp4`} type='video/mp4; codecs="avc1.640028, mp4a.40.2"' />
    <source src={`${name}.webm`} type="video/webm" />
  </>
);

/** A head says a sentence and the voice leaves it as strokes of ink. */
export function HeroFilm({ film, label, className }: { film: React.RefObject<HTMLVideoElement | null>; label: string; className?: string }) {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  // The finished picture, for those who want no motion and phones that refuse to start a film.
  const [stopped, setStopped] = useState(still);
  useEffect(() => {
    const query = window.matchMedia(WIDE);
    const turn = () => setWide(query.matches);
    query.addEventListener("change", turn);
    return () => query.removeEventListener("change", turn);
  }, []);
  useEffect(() => {
    const v = film.current;
    if (!v || still()) return;
    v.muted = true;
    v.play().then(
      () => setStopped(false),
      (e: Error) => e.name === "NotAllowedError" && setStopped(true)
    );
  }, [film, wide]);
  const name = wide ? "/film/voice-wide" : "/film/voice-tall";
  return (
    <div className={cn("overflow-hidden", className)}>
      <video
        key={name}
        ref={film}
        poster={`${name}-${stopped ? "end" : "start"}.webp`}
        muted
        playsInline
        preload="auto"
        role="img"
        aria-label={label}
        className="h-full w-full object-cover object-[50%_38%] wide:object-[50%_65%]"
      >
        <Sources name={name} />
      </video>
    </div>
  );
}

/** Where each chapter of the story film begins and ends, in seconds. */
const CHAPTERS = [[0, 2.04], [2.04, 3.96], [3.96, 5.92]] as const;

/** A voice is drawn, its wrong tone is found and set right: each chapter plays when it is reached. */
export function Story({ player }: { player: Player }) {
  const { story, line } = useT().welcome;
  const film = useRef<HTMLVideoElement>(null);
  const [at, setAt] = useState(-1);
  const steps = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    const watch = new IntersectionObserver(
      (seen) => seen.forEach((e) => e.isIntersecting && setAt(steps.current.indexOf(e.target as HTMLLIElement))),
      { rootMargin: "-62% 0px -37% 0px" }
    );
    steps.current.forEach((el) => el && watch.observe(el));
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const v = film.current;
    if (!v || at < 0) return;
    const [from, to] = CHAPTERS[at];
    let raf = 0;
    const run = () => {
      if (still()) {
        v.currentTime = to - 0.05;
        return;
      }
      if (v.currentTime < from - 0.3 || v.currentTime >= to - 0.1) v.currentTime = from;
      v.play().catch(() => (v.currentTime = to - 0.05));
      const stop = () => {
        if (v.currentTime >= to - 0.06) v.pause();
        else raf = requestAnimationFrame(stop);
      };
      raf = requestAnimationFrame(stop);
    };
    if (v.readyState) run();
    else v.addEventListener("loadedmetadata", run, { once: true });
    return () => {
      v.removeEventListener("loadedmetadata", run);
      cancelAnimationFrame(raf);
      v.pause();
    };
  }, [at]);

  return (
    <section className="wide:grid wide:grid-cols-[1.35fr_1fr]" aria-label={story[0][0]}>
      <div className="sticky top-0 z-10 bg-bg wide:h-svh wide:grid wide:items-center">
        <video
          ref={film}
          poster="/film/story-start.webp"
          muted
          playsInline
          preload="auto"
          role="img"
          aria-label={line}
          className="block w-full aspect-[4/3] max-h-[56svh] wide:max-h-none object-contain"
        >
          <Sources name="/film/story" />
        </video>
      </div>
      <ol>
        {story.map(([title, what], i) => (
          <li
            key={i} // not the title: another language must leave the watched elements in place
            ref={(el) => void (steps.current[i] = el)}
            className="container wide:pl-6 min-h-[62svh] wide:min-h-svh flex flex-col justify-start pt-8 wide:justify-center wide:pt-0"
          >
            <h2 className="font-display font-semibold tracking-tightest leading-[1.04] text-[clamp(2rem,3.9vw,4rem)] [text-wrap:balance]">{title}</h2>
            <p className="mt-4 text-lg sm:text-xl leading-snug max-w-[30rem]">{what}</p>
            {i > 0 && (
              <Listen
                on={player.playing === VOICE[i]}
                onClick={() => player.toggle(VOICE[i])}
                className="mt-6 self-start"
              />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
const VOICE = ["", "/demo/tone/wrong.wav", "/demo/tone/right.wav"];
