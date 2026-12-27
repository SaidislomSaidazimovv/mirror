import { clearClips } from "@/lib/clips";
import { useProgress } from "@/lib/progress";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

/** Consent to keep recordings of hard syllables on this device. */
export function KeepVoice({ onKeep, className }: { onKeep?: () => Promise<void>; className?: string }) {
  const t = useT().change;
  const keep = useProgress((s) => s.keepVoice);
  const setKeep = useProgress((s) => s.setKeepVoice);
  return (
    <label className={cn("flex items-start gap-3 cursor-pointer text-left", className)}>
      <input
        type="checkbox"
        checked={keep}
        onChange={(e) => {
          setKeep(e.target.checked);
          // Taking consent back removes what was kept under it.
          void (e.target.checked ? onKeep?.() : clearClips())?.catch(() => undefined);
        }}
        className="mt-0.5 h-5 w-5 shrink-0 accent-fg cursor-pointer"
      />
      <span className="text-sm leading-relaxed">
        {t.keep}
        <span className="block text-fg/60">{t.keepNote}</span>
      </span>
    </label>
  );
}
