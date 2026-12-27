import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n";
import { clearClips } from "@/lib/clips";
import { useProgress } from "@/lib/progress";

/** Deletes every result and recording kept on this device, once confirmed. */
export function ForgetAll({ onDone }: { onDone?: () => void }) {
  const t = useT().change;
  const clear = useProgress((s) => s.clear);
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="self-start text-sm text-fg/60 hover:text-fg underline underline-offset-4 decoration-line"
      >
        {t.forget}
      </button>
    );
  return (
    <div className="flex flex-wrap gap-3">
      <Button
        variant="signal"
        size="sm"
        onClick={() => {
          clear();
          clearClips().catch(() => undefined);
          setAsking(false);
          onDone?.();
        }}
      >
        {t.forgetSure}
      </Button>
      <Button variant="outline" size="sm" onClick={() => setAsking(false)}>
        {t.cancel}
      </Button>
    </div>
  );
}
