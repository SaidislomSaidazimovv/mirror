import { useId, useState, type ReactNode } from "react";
import { useT } from "@/i18n";

/** A heading whose explanation stays folded until it is asked for. */
export function Hint({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="flex items-center gap-3">
          {title}
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls={id}
            aria-label={t.common.explain}
            className="relative grid place-items-center h-6 w-6 shrink-0 rounded-full border border-line text-sm text-fg/60 hover:text-fg hover:border-fg/40 transition-colors after:absolute after:-inset-2.5 after:content-['']"
          >
            ?
          </button>
        </div>
        {aside}
      </div>
      <p id={id} hidden={!open} className="mt-3 text-sm text-fg/60 leading-relaxed max-w-3xl">
        {children}
      </p>
    </>
  );
}
