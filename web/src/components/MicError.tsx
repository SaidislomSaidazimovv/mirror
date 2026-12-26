import { AlertTriangle } from "lucide-react";
import type { MicFault } from "@/hooks/useRecorder";
import { useT } from "@/i18n";

/** Shown under a mic button when the recorder could not open the device. */
export function MicError({ fault }: { fault: MicFault | null }) {
  const t = useT();
  if (!fault) return null;
  return (
    <div
      role="alert"
      className="mx-auto max-w-md flex items-start gap-3 border border-signal/40 bg-signal-soft p-4 text-left font-data text-sm text-fg/70 leading-relaxed"
    >
      <AlertTriangle className="h-4 w-4 text-signal mt-0.5 shrink-0" />
      <div>
        {t.mic[fault]} {t.mic.help}
      </div>
    </div>
  );
}
