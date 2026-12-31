import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowUp, CloudOff, Mail, ShieldCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PlainHeader } from "@/components/Header";
import { HowItWorks } from "@/components/HowItWorks";
import { ToneExample } from "@/components/ToneExample";
import { useT } from "@/i18n";
import { useAccount, ways, withGoogle, withMail, type Ways } from "@/lib/account";

/** All that someone without an account sees: what Mirror does and the way in. */
export function Welcome() {
  const t = useT();
  const w = t.welcome;
  return (
    <div className="min-h-dvh bg-bg text-fg">
      <PlainHeader />
      <main>
        <div className="container py-8 sm:py-14 grid gap-8 lg:gap-14 lg:grid-cols-2 lg:items-center">
          <div className="min-w-0">
            <h1 className="font-stamp text-[1.7rem] sm:text-5xl lg:text-[2.75rem] xl:text-5xl leading-tight [overflow-wrap:anywhere]">{w.title}</h1>
            <p className="mt-4 sm:text-lg leading-relaxed">{w.lead}</p>
            <section id="sign-in" className="mt-6 sm:mt-8 max-w-md" aria-label={t.profile.signIn}>
              <SignInWays />
            </section>
          </div>
          <ToneExample />
        </div>

        <div className="border-t border-line bg-muted">
          <div className="container py-10 sm:py-16">
            <HowItWorks wide />
          </div>
        </div>

        <section className="container py-10 sm:py-16" aria-label={w.proof.title}>
          <h2 className="font-stamp text-2xl sm:text-4xl">{w.proof.title}</h2>
          <dl className="mt-6 sm:mt-8 grid gap-6 sm:grid-cols-3 sm:gap-8">
            {w.proof.figures.map(([value, what]) => (
              <div key={value} className="flex flex-col border-t-2 border-fg/80 pt-4">
                <dt className="order-2 mt-2 leading-relaxed">{what}</dt>
                <dd className="order-1 font-stamp text-5xl leading-none">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6 max-w-[42rem] text-sm text-fg/60 leading-relaxed">{w.proof.note}</p>
        </section>

        <div className="border-t border-line bg-fg text-bg">
          <div className="container py-10 sm:py-14 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <p className="flex items-start gap-3 max-w-[36rem] leading-relaxed">
              <ShieldCheck className="h-6 w-6 shrink-0" aria-hidden />
              <span>{w.safe}</span>
            </p>
            <a
              href="#sign-in"
              className="inline-flex items-center justify-center gap-2 shrink-0 h-12 px-6 bg-bg text-fg font-semibold hover:bg-bg/85 transition-colors"
            >
              <ArrowUp className="h-4 w-4" aria-hidden />
              {w.start}
            </a>
          </div>
        </div>
      </main>
    </div>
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

function SignInWays() {
  const t = useT();
  const p = t.profile;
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
  const failed = state === "failed" || cameBack;
  return (
    <>
      <div className="flex flex-col gap-5">
        {open.google && (
          <button
            type="button"
            disabled={state === "busy"}
            onClick={() => run(withGoogle, "busy")}
            className="flex w-full items-center justify-center gap-3 min-h-14 px-5 border border-fg/40 bg-white text-base font-semibold shadow-2 hover:border-fg disabled:opacity-50 transition-colors"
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
                className="h-12 min-w-0 shrink-0 sm:shrink sm:flex-1 border border-line bg-white px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fg"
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
