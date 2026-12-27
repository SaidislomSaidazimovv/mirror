import { useState } from "react";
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
        className="self-start text-sm text-fg/60 hover:text-fg underline underline-offset-4 decoration-line"
      >
        {t.forget}
      </button>
    );
  return (
    <div className="flex flex-wrap items-center gap-3">
      {signedIn && <p className="w-full text-sm">{profile.forgetAccount}</p>}
      <Button
        variant="signal"
        size="sm"
        onClick={() => {
          clear(signedIn);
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
