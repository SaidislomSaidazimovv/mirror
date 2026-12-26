import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ToneStaff } from "@/components/ToneStaff";
import { useSession } from "@/store/session";
import { useActiveSentence } from "@/lib/activeSentence";
import { useT } from "@/i18n";

/** Target syllables while recognition runs; the differing one is marked as
 *  soon as the result is in. */
export function AnalyzingStage() {
  const t = useT();
  const mismatch = useSession((s) => s.mismatch);
  const asrProvider = useSession((s) => s.asrProvider);
  const sentence = useActiveSentence();
  const done = asrProvider !== "none";

  return (
    <div className="container py-8 sm:py-12 md:py-14 grid place-items-center grid-cols-[minmax(0,1fr)] animate-in fade-in duration-500">
      <div className="w-full max-w-4xl">
        <div className="flex items-center justify-between mb-12">
          <Badge variant="default">{t.analyzing.badge}</Badge>
          <span className="font-data text-micro uppercase tracking-[0.22em] text-fg/60">
            {t.analyzing.provider[asrProvider]}
          </span>
        </div>
        <div className="relative overflow-hidden py-4 mb-8">
          <ToneStaff hanzi={sentence.hanzi} size="compact" flagged={done ? mismatch?.index : undefined} />
          {!done && (
            <span
              className="absolute inset-y-0 left-0 w-full border-r-2 border-signal animate-sweep"
              aria-hidden
            />
          )}
        </div>
        <div className="flex items-center justify-center gap-3 text-sm text-fg/60 h-5" role="status">
          {!done && <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />}
          {done ? t.analyzing.done : t.analyzing.working}
        </div>
      </div>
    </div>
  );
}
