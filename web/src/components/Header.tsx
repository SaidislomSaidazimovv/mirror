import { Badge } from "@/components/ui/badge";
import { StepIndicator } from "@/components/StepIndicator";
import { useSession, type TutorLanguage } from "@/store/session";
import { useT } from "@/i18n";

export function Header() {
  const t = useT();
  const uiLanguage = useSession((s) => s.uiLanguage);
  const setUiLanguage = useSession((s) => s.setUiLanguage);
  const stage = useSession((s) => s.stage);
  const attempts = useSession((s) => s.attemptsThisSession);

  return (
    <header className="border-b border-line">
      <div className="container flex items-center justify-between h-14 gap-2 sm:gap-4 md:gap-6">
        <div className="flex items-center gap-3 md:gap-4 shrink-0 min-w-0">
          <Wordmark />
          <span className="font-data text-[11px] text-fg/60 tracking-[0.22em] uppercase hidden xl:inline">
            {t.common.place}
          </span>
        </div>
        {/* v02 §6.2 step indicator — persists across stages so the
            viewer always knows where they are in the 4-step loop.
            It needs ~990px beside the badge, hence lg and not md. */}
        <div className="hidden lg:flex">
          <StepIndicator />
        </div>
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <Badge
            variant={
              stage === "recording"
                ? "live"
                : stage === "diagnosis"
                ? "signal"
                : stage === "golden"
                ? "gold"
                : "default"
            }
          >
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-current" />
            {t.stage[stage]}
          </Badge>
          {/* Loops counter is a clinical accent — hide it on narrow
              phones so the badge has breathing room. */}
          <span className="font-data text-[11px] text-fg/60 tracking-[0.18em] uppercase hidden md:inline whitespace-nowrap">
            {t.steps.loops} · {attempts.toString().padStart(2, "0")}
          </span>
          <select
            value={uiLanguage}
            onChange={(e) => setUiLanguage(e.target.value as TutorLanguage)}
            aria-label={t.common.language}
            className="font-data text-xs tracking-[0.12em] h-9 pl-2 pr-1 border border-line bg-bg text-fg/70 hover:text-fg hover:border-fg/30 cursor-pointer transition-colors"
          >
            <option value="uz" title="O'zbek">UZ</option>
            <option value="ru" title="Русский">RU</option>
            <option value="en" title="English">EN</option>
          </select>
        </div>
      </div>
    </header>
  );
}

function Wordmark() {
  const t = useT();
  // The Mirror AI brand logotype lives in /public as an SVG. We embed
  // it via <img> so colours / gradients render exactly as designed.
  // h-9 (36px) inside a 56px header — proportional to the original
  // composite the earlier wordmark replaces.
  return (
    <a href="/" className="flex items-center" aria-label={t.common.home}>
      <img
        src="/mirror-logo.svg"
        alt="Mirror"
        className="h-9 w-auto select-none"
        draggable={false}
      />
    </a>
  );
}
