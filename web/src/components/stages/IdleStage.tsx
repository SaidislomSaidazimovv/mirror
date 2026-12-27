import { useCallback, useState } from "react";
import { motion } from "motion/react";
import { Camera, Mic, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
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
 * The mic comes first and is never locked. A copy of the learner's voice is
 * offered below it and again beside the model voice; until there is one, the
 * model is a stock speaker and is named as such.
 */
export function IdleStage({ onStartRecording, onStartReference, onOpenCamera, micError }: Props) {
  const t = useT();
  const practised = useProgress((s) => Object.values(s.tones).some((l) => l.length > 0));
  const clone = useSession((s) => s.clone);
  const canClone = useSession((s) => s.canClone);
  const setCustomSentence = useSession((s) => s.setCustomSentence);
  // Own clone, a clone that failed, a stock voice the learner chose, or
  // nothing yet: each is named for what it is.
  const voice = !clone ? "none" : clone.source === "live" ? "own" : clone.voiceId === "demo-fallback" ? "failed" : "stock";

  // CustomSentenceModal is mounted unconditionally and toggled via
  // this flag — keeps the entrance/exit animation owned by the modal
  // itself instead of being tied to a remount.
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const closeLibrary = useCallback(() => setLibraryOpen(false), []);

  return (
    <div className="container py-6 sm:py-8 grid place-items-center grid-cols-[minmax(0,1fr)]">
      <div className="w-full">
        <div className="flex justify-end -mb-9 sm:-mb-7">
          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            className="font-data text-micro uppercase tracking-[0.22em] h-9 px-4 border border-line bg-bg text-fg/70 hover:text-fg hover:border-fg/30 transition-colors flex items-center gap-2 relative z-10"
          >
            <BookOpen className="h-3.5 w-3.5" /> {t.library.open}
          </button>
        </div>
        <SentencePrompt />

        <div className="mt-4 sm:mt-10 flex flex-col items-center gap-4">
          <div className="relative m-5 md:m-8">
            <BrushRing ready className="absolute -inset-7 md:-inset-8" />
            {/* v02 §6.2 mic spec:
                 - 120px diameter circle
                 - bg --fg-primary (near black)
                 - subtle inset radial gradient
                 - icon lucide Mic 36px white
                 - idle breathing scale 1↔1.015 over 3s ease-in-out
                 - hover scale 1.04 + shadow-3 (200ms)
                 - press scale 0.96 (100ms) */}
            <motion.button
              onClick={onStartRecording}
              className={
                // v02 §6.2 calls out 120px on desktop. On a 343px
                // mobile container that's a third of the width — we
                // step down to 96px so the rest of the page isn't
                // crowded out by the mic.
                "relative grid place-items-center w-24 h-24 md:w-30 md:h-30 rounded-full bg-fg text-bg shadow-2 transition-shadow duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal focus-visible:ring-offset-4 focus-visible:ring-offset-bg"
              }
              style={{
                backgroundImage:
                  "radial-gradient(circle at 50% 35%, rgba(255,255,255,0.08) 0%, transparent 60%)",
              }}
              animate={{ scale: [1, 1.015, 1] }}
              transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
              whileHover={{ scale: 1.04, transition: { duration: 0.2, ease: ease.out } }}
              whileTap={{ scale: 0.96, transition: { duration: 0.1, ease: ease.out } }}
              aria-label={t.idle.start}
            >
              {/* v02 §5.6 — subtle mesh dots inside the mic button. */}
              <span
                className="absolute inset-2 rounded-full bg-mesh-dots opacity-30 pointer-events-none"
                aria-hidden
              />
              <Mic className="h-9 w-9 relative" strokeWidth={1.5} />
            </motion.button>
          </div>

          <p className="md:hidden font-stamp text-lg text-center">{t.idle.tap}</p>
            <div className="hidden md:block font-data text-[11px] uppercase tracking-[0.22em] text-fg/60">
              {t.idle.press} <kbd className="px-1.5 py-0.5 border border-line text-fg/60 font-data text-[11px]">SPACE</kbd> {t.idle.toSpeak}
            </div>

          <MicError fault={micError} />

          <Button variant="outline" onClick={onOpenCamera}>
            <Camera className="h-4 w-4" /> {t.idle.camera}
          </Button>
          <LanguageToggle />
        </div>

        <div className="mt-14 max-w-4xl mx-auto">
          <div className="hairline mb-6" />
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* The steps are for the first visit; later their place is taken by results. */}
            {practised ? <PracticeCard /> : <BeliefCard />}
            {canClone ? <ReferenceCard state={voice} onStart={onStartReference} /> : <OwnVoiceLater />}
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
  state: "none" | "own" | "failed" | "stock";
  onStart: () => void;
}

function ReferenceCard({ state, onStart }: ReferenceCardProps) {
  const t = useT().idle;
  const body = { none: t.bodyNeeded, failed: t.bodyFailed, stock: t.bodyStock, own: t.bodyOwn }[state];

  return (
    <div className="clinical-card clinical-card-interactive p-5">
      <div className="font-stamp text-2xl leading-tight mb-2">{t.voice[state]}</div>
      <p className="text-fg/60 text-sm font-data leading-relaxed mb-4">{body}</p>
      <Button variant={state === "failed" ? "signal" : "outline"} size="sm" onClick={onStart}>
        {state === "own" ? t.recapture : t.capture}
      </Button>
    </div>
  );
}

/** While voices cannot be copied: said plainly, with what works instead. */
function OwnVoiceLater() {
  const t = useT();
  return (
    <div className="clinical-card p-5">
      <div className="font-stamp text-2xl leading-tight mb-2">{t.idle.voice.none}</div>
      <p className="text-sm font-semibold mb-2">{t.profile.notYet}</p>
      <p className="text-fg/60 text-sm font-data leading-relaxed">{t.profile.voiceNow}</p>
    </div>
  );
}

function BeliefCard() {
  const t = useT().idle;
  return (
    <div className="clinical-card clinical-card-interactive p-5">
      <h2 className="font-data text-[11px] uppercase tracking-[0.2em] text-fg/60 mb-3">{t.how}</h2>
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
