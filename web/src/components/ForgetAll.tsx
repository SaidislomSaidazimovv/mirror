import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n";
import { useAccount } from "@/lib/account";
import { clearClips } from "@/lib/clips";
import { useProgress } from "@/lib/progress";

/** Deletes every result and recording kept on this device, and in the account, once confirmed. */
export function ForgetAll({ onDone }: { onDone?: () => void }) {
  const { change: t, profile } = useT();
  const signedIn = useAccount((s) => s.signedIn);
  const clear = useProgress((s) => s.clear);
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="self-start inline-flex items-center gap-2 min-h-11 text-left text-sm text-fg/60 hover:text-fg underline underline-offset-4 decoration-line"
      >
        <Trash2 className="h-4 w-4 shrink-0" aria-hidden />
        {t.forget}
      </button>
    );
  return (
    <div className="flex flex-wrap items-center gap-3">
      {signedIn && <p className="w-full text-sm">{profile.forgetAccount}</p>}
      <Button
        variant="signal"
        className="h-11"
        onClick={() => {
          clear(signedIn);
          clearClips().catch(() => undefined);
          setAsking(false);
          onDone?.();
        }}
      >
        {t.forgetSure}
      </Button>
      <Button variant="outline" className="h-11" onClick={() => setAsking(false)}>
        {t.cancel}
      </Button>
    </div>
  );
}
