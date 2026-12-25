import { motion } from "motion/react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useSession, type AsrProvider } from "@/store/session";
import { useActiveSentence } from "@/lib/activeSentence";
import { ease } from "@/motion/presets";

const PROVIDER_LABEL: Record<AsrProvider, string> = {
  browser: "Browser speech recognition",
  openai: "OpenAI transcription",
  huggingface: "Whisper Large V3",
  none: "Listening",
};

/** Target syllables while recognition runs; the differing one is marked as
 *  soon as the result is in. */
export function AnalyzingStage() {
  const mismatch = useSession((s) => s.mismatch);
  const asrProvider = useSession((s) => s.asrProvider);
  const syllables = useActiveSentence()?.syllables ?? [];
  const done = asrProvider !== "none";

  return (
    <div className="container py-8 sm:py-12 md:py-14 grid place-items-center animate-in fade-in duration-500">
      <div className="w-full max-w-3xl">
        <div className="flex items-center justify-between mb-12">
          <Badge variant="default">CHECKING SYLLABLES</Badge>
          <span className="font-data text-micro uppercase tracking-[0.22em] text-fg/40">
            {PROVIDER_LABEL[asrProvider]}
          </span>
        </div>
        <div className="flex justify-center flex-wrap gap-2 mb-10">
          {syllables.map((syl, i) => {
            const flagged = done && i === mismatch?.index;
            return (
              <motion.div
                key={`${syl}-${i}`}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: done && mismatch && !flagged ? 0.4 : 1, scale: 1 }}
                transition={{ duration: 0.25, ease: ease.out }}
                className={cn(
                  "w-20 h-20 grid place-items-center rounded-md text-2xl font-medium",
                  "transition-colors duration-300 ease-out shadow-1 border",
                  flagged ? "bg-signal/10 border-signal text-signal" : "bg-white border-line text-fg"
                )}
              >
                {syl}
              </motion.div>
            );
          })}
        </div>
        <div className="flex items-center justify-center gap-3 text-sm text-fg/60 h-5" role="status">
          {!done && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />}
          {done ? "Compared with the target sentence" : "Recognising what you said"}
        </div>
      </div>
    </div>
  );
}
