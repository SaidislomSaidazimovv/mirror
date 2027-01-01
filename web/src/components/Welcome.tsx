import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { CloudOff, Mail, Mic, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HeroFilm, Story } from "@/components/Film";
import { PlainHeader } from "@/components/Header";
import { Listen, usePlayer } from "@/components/Listen";
import { TryIt } from "@/components/TryIt";
import { MouthView } from "@/components/MouthView";
import { useT } from "@/i18n";
import { useAccount, ways, withGoogle, withMail, type Ways } from "@/lib/auth";
import type { Syllable } from "@/lib/pronunciation";
import { applyTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const WORDS = [["搭", "dā"], ["达", "dá"], ["打", "dǎ"], ["大", "dà"]] as const;
const XUE: Syllable = { char: "学", pinyin: "xué", initial: "x", final: "ue", tone: 2, spoken: 2 };
const BIG = "font-display font-semibold tracking-tightest leading-[1.04] text-[clamp(2.1rem,5vw,4.5rem)] [text-wrap:balance] [overflow-wrap:anywhere]";

/** All that someone without an account sees: Mirror at work, and the way in. */
export function Welcome() {
  const t = useT();
  const w = t.welcome;
  const player = usePlayer();
  const film = useRef<HTMLVideoElement>(null);
  const way = useSignIn();
  useLayoutEffect(() => {
    document.documentElement.classList.add("sheet");
    applyTheme();
    return () => {
      document.documentElement.classList.remove("sheet");
      applyTheme();
    };
  }, []);

  return (
    <div className="sheet bg-bg text-fg">
      <PlainHeader />
      <main>
        <div className="relative wide:min-h-[max(38rem,calc(100svh-57px))] flex flex-col">
          <h1 className="relative z-[1] container pt-7 wide:pt-10 font-display font-semibold tracking-tightest leading-[1] text-[clamp(2.6rem,6.4vw,6rem)] [overflow-wrap:anywhere]">
            <span className="block wide:max-w-[64%]">{w.title}</span>
          </h1>
          <HeroFilm film={film} label={w.line} className="aspect-[4/3] max-h-[38svh] w-full wide:max-h-none wide:aspect-auto wide:absolute wide:inset-0" />
          <div className="relative z-[1] container pt-5 pb-10 wide:mt-auto wide:pb-10">
            <div className="grid gap-6 wide:gap-12 wide:grid-cols-[1fr_minmax(0,17rem)] xl:wide:grid-cols-[1fr_minmax(0,21rem)] wide:items-end wide:max-w-[74%] wide:mx-0">
              <div>
                <p className="text-lg sm:text-xl leading-snug max-w-[32rem]">{w.lead}</p>
                <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <Listen on={player.playing === "film"} onClick={() => player.toggle("film", film.current)} />
                  <a href="#try" className="inline-flex items-center gap-2 min-h-12 font-semibold underline underline-offset-4 decoration-2 decoration-signal hover:text-signal-600">
                    <Mic className="h-5 w-5" aria-hidden />
                    {w.tryIt.title}
                  </a>
                </div>
              </div>
              <section id="sign-in" aria-label={t.profile.signIn}>
                <SignInWays way={way} />
              </section>
            </div>
          </div>
        </div>

        <TryIt
          player={player}
          title={w.tryIt.title}
          next={<StartButton way={way}>{w.tryIt.next}</StartButton>}
        />

        <Story player={player} />

        <section className="container pt-16 sm:pt-28" aria-label={w.tones.title}>
          <h2 className={BIG}>{w.tones.title}</h2>
          <p className="mt-4 text-lg sm:text-xl">{w.tones.lead}</p>
          <div className="mt-8 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-10 sm:gap-x-8">
            {WORDS.map(([char, pinyin], i) => {
              const url = `/demo/tone/da${i + 1}.wav`;
              const on = player.playing === url;
              return (
                <button key={char} type="button" onClick={() => player.toggle(url)} className="group flex flex-col items-start text-left min-w-0">
                  <span lang="zh" className={cn("font-brush leading-none text-[clamp(5rem,13vw,10.5rem)] transition-colors duration-200 group-hover:text-signal-600", on && "text-signal-600")}>
                    {char}
                  </span>
                  <img
                    // A new one starts its drawing from the beginning.
                    key={String(on)}
                    src={`/film/da${i + 1}.webp`}
                    alt=""
                    width={960}
                    height={600}
                    loading="lazy"
                    className={cn("w-full h-auto -mx-[4%]", on && "tone-drawn")}
                  />
                  <span className="text-2xl sm:text-3xl font-semibold">{pinyin}</span>
                  <span className="mt-1 sm:text-lg">{w.tones.words[i]}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="container py-20 sm:py-32 grid gap-8 lg:grid-cols-[minmax(0,34rem)_1fr] lg:gap-20 lg:items-center" aria-label={w.mouth[0]}>
          <div className="min-w-0 lg:order-2">
            <h2 className={BIG}>{w.mouth[0]}</h2>
            <p className="mt-5 text-lg sm:text-xl leading-snug max-w-[32rem]">{w.mouth[1]}</p>
          </div>
          <div className="min-w-0">
            <MouthView syllable={XUE} seconds={2.4} pause={0.8} />
          </div>
        </section>

        <section className="container" aria-label={w.proof.title}>
          <h2 className={BIG}>{w.proof.title}</h2>
          <dl className="mt-10 grid gap-12 md:grid-cols-2 md:gap-16">
            {w.proof.figures.map(([value, what], i) => (
              <div key={value} className="flex flex-col">
                <dt className="order-3 mt-3 text-lg leading-snug max-w-[30rem]">{what}</dt>
                <dd className="order-2 mt-6 font-display font-semibold tracking-tightest leading-none text-6xl sm:text-7xl tabular-nums">{value}</dd>
                <Hundred value={value} wrong={i === 1} />
              </div>
            ))}
          </dl>
          <p className="mt-8 max-w-[42rem] text-fg/70 leading-relaxed">{w.proof.note}</p>
        </section>

        <section className="pt-24 sm:pt-36" aria-label={w.end}>
          <div className="container flex flex-col items-center text-center">
            <h2 className={BIG}>{w.end}</h2>
            <StartButton way={way} className="mt-8">{w.start}</StartButton>
            <p className="mt-5 flex items-start gap-2 text-left leading-relaxed max-w-[34rem]">
              <ShieldCheck className="h-6 w-6 shrink-0" aria-hidden />
              {w.safe}
            </p>
            <p className="mt-6 text-sm text-fg/60 leading-relaxed max-w-[42rem]">{w.source}</p>
          </div>
          <img src="/film/pair.webp" alt="" width={1920} height={900} loading="lazy" className="mt-6 block w-full h-auto min-h-[16rem] object-cover max-w-[1920px] mx-auto" />
        </section>
      </main>
    </div>
  );
}

/** A hundred marks, `value` of them filled one after another once they are seen. */
function Hundred({ value, wrong }: { value: number; wrong: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.4 });
    if (ref.current) watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={ref} className="order-1 grid grid-cols-[repeat(20,minmax(0,1fr))] gap-[3px] sm:gap-1.5" aria-hidden>
      {Array.from({ length: 100 }, (_, i) => (
        <span
          key={i}
          className={cn("aspect-square rounded-full transition-colors duration-300", seen && i < value ? (wrong ? "bg-signal-deep" : "bg-fg") : "bg-fg/10")}
          style={{ transitionDelay: `${i * (wrong ? 90 : 12)}ms` }}
        />
      ))}
    </div>
  );
}

/** Straight to Google where that is open, else to the ways in. */
function StartButton({ way, className, children }: { way: ReturnType<typeof useSignIn>; className?: string; children: string }) {
  return (
    <button
      type="button"
      disabled={way.state === "busy"}
      onClick={() =>
        typeof way.open === "object" && way.open.google
          ? way.google()
          : document.getElementById("sign-in")?.scrollIntoView({ block: "center" })
      }
      className={cn("inline-flex items-center justify-center gap-3 min-h-14 w-full sm:w-auto px-4 sm:px-12 bg-fg text-bg text-lg font-semibold hover:bg-fg/85 disabled:opacity-50 transition-colors", className)}
    >
      <GoogleMark />
      {children}
    </button>
  );
}

/** Google's own mark, in the colours it asks for. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** Which ways in are open, and the one that is being taken. */
function useSignIn() {
  const [open, setOpen] = useState<Ways | "asking" | "unreachable">("asking");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"ready" | "busy" | "sent" | "failed">("ready");
  const cameBack = useAccount((s) => s.failed);

  const ask = useCallback(() => {
    setOpen("asking");
    ways().then(setOpen, () => setOpen("unreachable"));
  }, []);
  useEffect(ask, [ask]);

  // Back from Google's page with the browser's own button, the page is shown as it was left.
  useEffect(() => {
    const shown = (e: PageTransitionEvent) => e.persisted && setState("ready");
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);

  const run = (job: () => Promise<void>, then: "busy" | "sent") => {
    setState("busy");
    useAccount.setState({ failed: false });
    job().then(() => setState(then), () => setState("failed"));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(() => withMail(email.trim()), "sent");
  };

  return { open, ask, email, setEmail, state, failed: state === "failed" || cameBack, submit, google: () => run(withGoogle, "busy") };
}

function SignInWays({ way }: { way: ReturnType<typeof useSignIn> }) {
  const t = useT();
  const p = t.profile;
  const { open, ask, email, setEmail, state, failed, submit, google } = way;
  // The place is kept, so that nothing jumps when the answer comes.
  if (open === "asking") return <div className="h-[6.5rem]" aria-busy />;
  if (open === "unreachable")
    return (
      <>
        <p className="flex items-center gap-2 font-semibold">
          <CloudOff className="h-5 w-5 shrink-0" aria-hidden />
          {p.unreachable}
        </p>
        <Button variant="outline" className="mt-4 h-12" onClick={ask}>
          {p.retry}
        </Button>
      </>
    );
  if (!open.google && !open.mail) return <p className="font-semibold">{p.closed}</p>;
  return (
    <>
      <div className="flex flex-col gap-5">
        {open.google && (
          <button
            type="button"
            disabled={state === "busy"}
            onClick={google}
            className="flex w-full items-center justify-center gap-3 min-h-14 px-5 bg-fg text-bg text-base font-semibold hover:bg-fg/85 disabled:opacity-50 transition-colors"
          >
            <GoogleMark />
            {p.google}
          </button>
        )}
        {open.mail && state !== "sent" && (
          <form onSubmit={submit}>
            <label htmlFor="account-email" className="text-sm font-semibold">
              {p.mail}
            </label>
            <div className="mt-2 flex flex-col sm:flex-row gap-2">
              <input
                id="account-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-12 min-w-0 shrink-0 sm:shrink sm:flex-1 border border-line bg-bg px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fg"
              />
              <Button type="submit" variant="outline" className="h-12" disabled={state === "busy"}>
                <Mail className="h-4 w-4" aria-hidden />
                {p.send}
              </Button>
            </div>
          </form>
        )}
      </div>
      <p role="status" className="mt-4 flex items-start gap-2 text-sm font-semibold empty:hidden">
        {state === "sent" ? (
          <>
            <Mail className="h-5 w-5 shrink-0" aria-hidden />
            <span className="min-w-0 break-words">{p.sent(email.trim())}</span>
          </>
        ) : failed ? (
          <>
            <TriangleAlert className="h-5 w-5 shrink-0" aria-hidden />
            <span>{p.failed}</span>
          </>
        ) : null}
      </p>
      <p className="mt-4 text-sm text-fg/60 leading-relaxed">
        {t.welcome.agree[0]}
        <a href="/privacy" className="underline underline-offset-4 hover:text-fg">{t.welcome.agree[1]}</a>
      </p>
    </>
  );
}
