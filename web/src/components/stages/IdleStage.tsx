import { useCallback, useState } from "react";
import { motion } from "motion/react";
import { Camera, Mic, AlertCircle, ArrowRight, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LanguageToggle } from "@/components/LanguageToggle";
import { MicError } from "@/components/MicError";
import { SentencePrompt } from "@/components/SentencePrompt";
import { CustomSentenceModal } from "@/components/CustomSentenceModal";
import { SentenceLibrary } from "@/components/SentenceLibrary";
import { PracticeCard } from "@/components/PracticeCard";
import type { MicFault } from "@/hooks/useRecorder";
import { useT } from "@/i18n";
import { useProgress } from "@/lib/progress";
import { useSession } from "@/store/session";
import { BrushRing } from "@/components/Brush";
import { ease } from "@/motion/presets";

interface Props {
  onStartRecording: () => void;
  onStartReference: () => void;
  onOpenCamera: () => void;
  micError: MicFault | null;
}

/**
 * The opening screen — mic button, target sentence, language toggle.
 *
 * The mic is GATED on having a voice clone. Without a clone, the
 * Golden Voice step would either fall back to a stranger's voice
 * (Reference Audio Trap, §3) or quietly play the preset demo voice
 * pretending to be the user. Forcing reference capture first keeps
 * the "your own voice" claim honest. A judge-shortcut "Skip with
 * demo voice" button lives on the ReferenceStage for time-pressed
 * walkthroughs.
 */
export function IdleStage({ onStartRecording, onStartReference, onOpenCamera, micError }: Props) {
  const t = useT();
  const practised = useProgress((s) => Object.values(s.tones).some((l) => l.length > 0));
  const clone = useSession((s) => s.clone);
  const setCustomSentence = useSession((s) => s.setCustomSentence);
  const micEnabled = !!clone;
  const usingDemoVoice = clone?.source === "fallback";
  // Differentiate explicit Skip (voiceId points at DEMO_USER) from a
  // failed clone attempt (voiceId === "demo-fallback"). The body copy
  // and CTA should not lie to a user who actually recorded a reference.
  const cloneFailed = usingDemoVoice && clone?.voiceId === "demo-fallback";

  // CustomSentenceModal is mounted unconditionally and toggled via
  // this flag — keeps the entrance/exit animation owned by the modal
  // itself instead of being tied to a remount.
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const closeLibrary = useCallback(() => setLibraryOpen(false), []);

  return (
    <div className="container py-6 sm:py-8 grid place-items-center grid-cols-[minmax(0,1fr)]">
      <div className="w-full">
        <div className="flex justify-end mb-4 sm:-mb-7">
          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            className="font-data text-micro uppercase tracking-[0.22em] h-9 px-4 border border-line bg-bg text-fg/70 hover:text-fg hover:border-fg/30 transition-colors flex items-center gap-2 relative z-10"
          >
            <BookOpen className="h-3.5 w-3.5" /> {t.library.open}
          </button>
        </div>
        <SentencePrompt />

        <div className="mt-9 sm:mt-10 flex flex-col items-center gap-4">
          <div className="relative m-7 md:m-8">
            <BrushRing ready={micEnabled} className="absolute -inset-7 md:-inset-8" />
            {/* v02 §6.2 mic spec:
                 - 120px diameter circle
                 - bg --fg-primary (near black)
                 - subtle inset radial gradient
                 - icon lucide Mic 36px white
                 - idle breathing scale 1↔1.015 over 3s ease-in-out
                 - hover scale 1.04 + shadow-3 (200ms)
                 - press scale 0.96 (100ms)
                 Locked state: no breathing, no hover, opacity-40, cursor
                 not-allowed. Clicking the locked mic routes the user to
                 ReferenceStage instead of recording — that's the only
                 path forward when no clone exists. */}
            <motion.button
              onClick={micEnabled ? onStartRecording : onStartReference}
              className={
                // v02 §6.2 calls out 120px on desktop. On a 343px
                // mobile container that's a third of the width — we
                // step down to 96px so the rest of the page isn't
                // crowded out by the mic.
                "relative grid place-items-center w-24 h-24 md:w-30 md:h-30 rounded-full bg-fg text-bg shadow-2 transition-shadow duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-4 focus-visible:ring-offset-bg " +
                (micEnabled ? "" : "opacity-40 cursor-pointer")
              }
              style={{
                backgroundImage:
                  "radial-gradient(circle at 50% 35%, rgba(255,255,255,0.08) 0%, transparent 60%)",
              }}
              animate={micEnabled ? { scale: [1, 1.015, 1] } : { scale: 1 }}
              transition={
                micEnabled
                  ? { duration: 3, repeat: Infinity, ease: "easeInOut" }
                  : { duration: 0 }
              }
              whileHover={
                micEnabled
                  ? { scale: 1.04, transition: { duration: 0.2, ease: ease.out } }
                  : undefined
              }
              whileTap={
                micEnabled
                  ? { scale: 0.96, transition: { duration: 0.1, ease: ease.out } }
                  : undefined
              }
              aria-label={micEnabled ? t.idle.start : t.idle.captureFirst}
            >
              {/* v02 §5.6 — subtle mesh dots inside the mic button. */}
              <span
                className="absolute inset-2 rounded-full bg-mesh-dots opacity-30 pointer-events-none"
                aria-hidden
              />
              <Mic className="h-9 w-9 relative" strokeWidth={1.5} />
            </motion.button>
          </div>

          <div className="text-center max-w-xs sm:max-w-none">
            {micEnabled ? (
              <div className="font-data text-[11px] uppercase tracking-[0.22em] text-fg/60 leading-relaxed">
                {/* Full clause on tablets+; mobile drops the
                    "hold to record" middle clause so the line keeps
                    the keyboard hint legible at 288px width. */}
                {t.idle.press} <kbd className="px-1.5 py-0.5 border border-line text-fg/60 font-data text-[11px]">SPACE</kbd> {t.idle.toSpeak}
                <span className="hidden sm:inline">{t.idle.hold}</span>
                <span>{t.idle.autoStop}</span>
              </div>
            ) : (
              <div className="font-data text-[11px] uppercase tracking-[0.22em] text-signal leading-relaxed">
                {t.idle.required}
              </div>
            )}
          </div>

          <MicError fault={micError} />

          {micEnabled && (
            <div className="mt-2 flex items-center gap-4">
              <LanguageToggle />
            </div>
          )}

          {!micEnabled && (
            <Button variant="signal" size="xl" onClick={onStartReference}>
              {t.idle.capture} <ArrowRight className="h-4 w-4" />
            </Button>
          )}

          <Button variant="outline" onClick={onOpenCamera}>
            <Camera className="h-4 w-4" /> {t.idle.camera}
          </Button>
        </div>

        <div className="mt-14 max-w-4xl mx-auto">
          <div className="hairline mb-6" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <ReferenceCard
              hasClone={!!clone}
              usingDemoVoice={usingDemoVoice}
              cloneFailed={cloneFailed}
              onStart={onStartReference}
            />
            {practised ? <PracticeCard /> : <BeliefCard />}
          </div>
        </div>
      </div>

      <SentenceLibrary open={libraryOpen} onClose={closeLibrary} onNew={() => setCustomModalOpen(true)} />
      <CustomSentenceModal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        onSelect={setCustomSentence}
      />
    </div>
  );
}

interface ReferenceCardProps {
  hasClone: boolean;
  usingDemoVoice: boolean;
  cloneFailed: boolean;
  onStart: () => void;
}

function ReferenceCard({ hasClone, usingDemoVoice, cloneFailed, onStart }: ReferenceCardProps) {
  const t = useT().idle;
  // Four-state badge logic:
  //   - hasClone && !usingDemoVoice → user's live clone, the honest path
  //   - cloneFailed                 → reference recorded but /api/clone
  //     came back as "demo-fallback". We don't pretend the user skipped;
  //     we explicitly invite them to retry.
  //   - hasClone &&  usingDemoVoice → judge took the Skip route, demo
  //     voice is in use (we name it explicitly so the user knows what
  //     Golden Voice will play)
  //   - !hasClone                   → mandatory pre-flight state
  const badgeVariant: "default" | "signal" = hasClone && !cloneFailed ? "default" : "signal";
  const state = !hasClone ? "required" : cloneFailed ? "failed" : usingDemoVoice ? "stock" : "own";
  const heading = !hasClone || cloneFailed ? t.headingNeeded : t.headingReady;
  const body = { required: t.bodyNeeded, failed: t.bodyFailed, stock: t.bodyStock, own: t.bodyOwn }[state];

  return (
    <div className="clinical-card clinical-card-interactive p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="font-data text-[11px] uppercase tracking-[0.2em] text-fg/60">{t.step0}</span>
        <Badge variant={badgeVariant}>{t.badge[state]}</Badge>
      </div>
      <div className="font-stamp text-2xl leading-tight mb-2">{heading}</div>
      <p className="text-fg/50 text-sm font-data leading-relaxed mb-4">{body}</p>
      <Button variant={cloneFailed ? "signal" : "outline"} size="sm" onClick={onStart}>
        {hasClone ? t.recapture : t.capture}
      </Button>
    </div>
  );
}

function BeliefCard() {
  const t = useT().idle;
  return (
    <div className="clinical-card clinical-card-interactive p-5">
      <div className="flex items-center justify-between mb-3">
        <span className="font-data text-[11px] uppercase tracking-[0.2em] text-fg/60">{t.how}</span>
        <span className="text-fg/60 inline-flex items-center gap-1">
          <AlertCircle className="h-3 w-3" /> <span className="font-data text-[11px] uppercase tracking-[0.18em]">{t.howCount}</span>
        </span>
      </div>
      <ol className="space-y-2 text-sm font-data text-fg/60 leading-relaxed">
        {t.howSteps.map(([name, what], i) => (
          <li key={name} className="flex gap-3">
            <span className="w-5">0{i + 1}</span>
            <span>
              <span className="text-fg">{name}</span> {what}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
