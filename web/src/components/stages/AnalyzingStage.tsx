import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ToneStaff } from "@/components/ToneStaff";
import { useSession, type AsrProvider } from "@/store/session";
import { useActiveSentence } from "@/lib/activeSentence";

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
  const sentence = useActiveSentence();
  const done = asrProvider !== "none";

  return (
    <div className="container py-8 sm:py-12 md:py-14 grid place-items-center grid-cols-[minmax(0,1fr)] animate-in fade-in duration-500">
      <div className="w-full max-w-4xl">
        <div className="flex items-center justify-between mb-12">
          <Badge variant="default">CHECKING SYLLABLES</Badge>
          <span className="font-data text-micro uppercase tracking-[0.22em] text-fg/60">
            {PROVIDER_LABEL[asrProvider]}
          </span>
        </div>
        <div className="relative overflow-hidden py-4 mb-8">
          <ToneStaff hanzi={sentence?.hanzi ?? ""} size="compact" flagged={done ? mismatch?.index : undefined} />
          {!done && (
            <span
              className="absolute inset-y-0 left-0 w-full border-r-2 border-signal animate-sweep"
              aria-hidden
            />
          )}
        </div>
        <div className="flex items-center justify-center gap-3 text-sm text-fg/60 h-5" role="status">
          {!done && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />}
          {done ? "Compared with the target sentence" : "Recognising what you said"}
        </div>
      </div>
    </div>
  );
}
