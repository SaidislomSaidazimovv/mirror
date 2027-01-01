import { clearClips } from "@/lib/clips";
import { useProgress } from "@/lib/progress";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";

/** The consent, and how it is given or taken back. */
export function useKeepVoice(onKeep?: () => Promise<void>): [boolean, (keep: boolean) => void] {
  const keep = useProgress((s) => s.keepVoice);
  const setKeep = useProgress((s) => s.setKeepVoice);
  return [
    keep,
    (next) => {
      setKeep(next);
      // Taking consent back removes what was kept under it.
      void (next ? onKeep?.() : clearClips())?.catch(() => undefined);
    },
  ];
}

/** Consent to keep recordings of hard syllables on this device. */
export function KeepVoice({ onKeep, className }: { onKeep?: () => Promise<void>; className?: string }) {
  const t = useT().change;
  const [keep, setKeep] = useKeepVoice(onKeep);
  return (
    <label className={cn("flex items-start gap-3 cursor-pointer text-left", className)}>
      <input
        type="checkbox"
        checked={keep}
        onChange={(e) => setKeep(e.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 accent-fg cursor-pointer"
      />
      <span className="text-sm leading-relaxed">
        {t.keep}
        <span className="block text-fg/60">{t.keepNote}</span>
      </span>
    </label>
  );
}
