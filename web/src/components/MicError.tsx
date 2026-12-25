import { AlertTriangle } from "lucide-react";

/** Shown under a mic button when the recorder could not open the device. */
export function MicError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="mx-auto max-w-md flex items-start gap-3 border border-signal/40 bg-signal-soft p-4 text-left font-data text-sm text-fg/70 leading-relaxed"
    >
      <AlertTriangle className="h-4 w-4 text-signal mt-0.5 shrink-0" />
      <div>
        {message} Allow the microphone for this site in your browser settings,
        then try again.
      </div>
    </div>
  );
}
