import { L1_LABELS } from "@/lib/demoData";
import { useSession } from "@/store/session";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n";

/**
 * Two-state segmented control. The user's selection here drives the
 * L1 label the diagnosis card uses — we deliberately ask up front
 * rather than trying to infer L1 from the audio, because the
 * speakers we target know their own first language better than any
 * inferred guess.
 */
export function LanguageToggle() {
  const t = useT();
  const l1 = useSession((s) => s.l1);
  const setL1 = useSession((s) => s.setL1);

  return (
    <div className="inline-flex items-center border border-line bg-bg p-0.5">
      <span className="font-data text-[11px] uppercase tracking-[0.18em] text-fg/60 px-3">
        {t.idle.yourL1}
      </span>
      {(Object.keys(L1_LABELS) as Array<keyof typeof L1_LABELS>).map((code) => {
        const active = l1 === code;
        return (
          <button
            key={code}
            onClick={() => setL1(code)}
            className={cn(
              "font-stamp uppercase tracking-tighter text-xs px-4 h-10 transition-colors",
              active ? "bg-fg text-bg" : "text-fg/60 hover:text-fg"
            )}
            aria-pressed={active}
          >
            {L1_LABELS[code]}
          </button>
        );
      })}
    </div>
  );
}
