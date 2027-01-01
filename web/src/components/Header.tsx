import { Mic, ScanFace, TrendingUp, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StepIndicator } from "@/components/StepIndicator";
import { useSession, type TutorLanguage } from "@/store/session";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

export type Place = "practice" | "mirror" | "change" | "profile";
/** The profile has its own button beside the language. */
const PLACES: Exclude<Place, "profile">[] = ["practice", "mirror", "change"];
const ICONS = { practice: Mic, mirror: ScanFace, change: TrendingUp };

/** `at`: which part of the app is open; null inside an exercise, where the
 *  header shows its steps instead of the menu. */
export function Header({ at, onGo }: { at: Place | null; onGo: (to: Place) => void }) {
  const t = useT();
  const stage = useSession((s) => s.stage);

  return (
    <header className="border-b border-line">
      <div className="container flex items-center justify-between h-14 gap-2 sm:gap-4 md:gap-6">
        <div className="flex items-center gap-3 md:gap-4 shrink-0 min-w-0">
          <Wordmark />
        </div>
        {/* v02 §6.2 step indicator — persists across stages so the
            viewer always knows where they are in the 4-step loop.
            It needs ~990px beside the badge, hence lg and not md. */}
        {at ? (
          <nav className="flex self-stretch max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-40 max-sm:bg-bg max-sm:border-t max-sm:border-line max-sm:pb-[env(safe-area-inset-bottom)]" aria-label={t.nav.label}>
            {PLACES.map((p) => {
              const Icon = ICONS[p];
              return (
              <button
                key={p}
                type="button"
                aria-current={p === at ? "page" : undefined}
                onClick={() => p !== at && onGo(p)}
                className={cn(
                  "relative flex items-center justify-center gap-2 px-4 text-sm transition-colors max-sm:flex-1 max-sm:h-14 max-sm:flex-col max-sm:gap-1 max-sm:px-1 max-sm:text-xs",
                  p === at ? "text-fg font-semibold" : "text-fg/60 hover:text-fg"
                )}
              >
                <Icon className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden />
                {t.nav[p]}
                {p === at && <span className="absolute inset-x-4 bottom-0 max-sm:bottom-auto max-sm:top-0 h-0.5 bg-fg" aria-hidden />}
              </button>
              );
            })}
          </nav>
        ) : (
          <div className="hidden lg:flex">
            <StepIndicator />
          </div>
        )}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* The steps beside it say the same on a wide screen. */}
          <Badge
            className={at ? "hidden" : "lg:hidden"}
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
          <LanguageSelect />
          {at && (
            <button
              type="button"
              aria-label={t.profile.title}
              aria-current={at === "profile" ? "page" : undefined}
              onClick={() => at !== "profile" && onGo("profile")}
              className={cn(
                "flex items-center justify-center h-11 w-11 border transition-colors",
                at === "profile" ? "bg-fg text-bg border-fg" : "border-line text-fg/70 hover:text-fg hover:border-fg/30"
              )}
            >
              <UserRound className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

/** For the pages outside the app: nothing but the way home and the language. */
export function PlainHeader() {
  return (
    <header className="border-b border-line">
      <div className="container flex items-center justify-between h-14">
        <Wordmark />
        <LanguageSelect />
      </div>
    </header>
  );
}

function LanguageSelect() {
  const t = useT();
  const uiLanguage = useSession((s) => s.uiLanguage);
  const setUiLanguage = useSession((s) => s.setUiLanguage);
  return (
    <select
      value={uiLanguage}
      onChange={(e) => setUiLanguage(e.target.value as TutorLanguage)}
      aria-label={t.common.language}
      className="font-data text-xs tracking-[0.12em] h-11 pl-2 pr-1 border border-line bg-bg text-fg/70 hover:text-fg hover:border-fg/30 cursor-pointer transition-colors"
    >
      <option value="uz" title="O'zbek">UZ</option>
      <option value="ru" title="Русский">RU</option>
      <option value="en" title="English">EN</option>
    </select>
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
      <img src="/mirror-logo.svg" alt="Mirror" className="h-9 w-auto select-none dark:hidden" draggable={false} />
      <img src="/mirror-logo-night.svg" alt="Mirror" className="h-9 w-auto select-none hidden dark:block" draggable={false} />
    </a>
  );
}
