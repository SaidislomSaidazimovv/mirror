import { useState, type ReactNode } from "react";
import { ChevronRight, Trash2, UserX, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n";
import { deleteAccount } from "@/lib/account";
import { useAccount } from "@/lib/auth";
import { clearClips } from "@/lib/clips";
import { useProgress } from "@/lib/progress";

/** A deletion that says what will be lost and asks once more. */
function Deletion({ icon: Icon, name, sure, note, row, run }: { icon: LucideIcon; name: string; sure: string; note?: ReactNode; row?: boolean; run: () => void | Promise<void> }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await run();
      setAsking(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  if (!asking)
    return row ? (
      <button type="button" onClick={() => setAsking(true)} className="group w-full min-h-15 py-3 flex items-center gap-3 text-left">
        <Icon className="h-5 w-5 shrink-0 text-fg/60" aria-hidden />
        <span className="flex-1 min-w-0">{name}</span>
        <ChevronRight className="h-5 w-5 shrink-0 text-fg/40 group-hover:text-fg transition-colors" aria-hidden />
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="self-start inline-flex items-center gap-2 min-h-11 text-left text-sm text-fg/60 hover:text-fg underline underline-offset-4 decoration-line"
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden />
        {name}
      </button>
    );
  return (
    <div className="py-4 flex flex-wrap items-center gap-3">
      {note && <p className="w-full text-sm">{note}</p>}
      <Button variant="signal" className="h-11" disabled={busy} onClick={go}>
        {sure}
      </Button>
      <Button variant="outline" className="h-11" onClick={() => setAsking(false)}>
        {t.change.cancel}
      </Button>
      {failed && <p role="alert" className="w-full text-sm">{t.profile.unreachable}</p>}
    </div>
  );
}

/** Deletes every result and recording kept on this device, and in the account, once confirmed. */
export function ForgetAll({ onDone, row }: { onDone?: () => void; row?: boolean }) {
  const { change: t, profile } = useT();
  const signedIn = useAccount((s) => s.signedIn);
  const clear = useProgress((s) => s.clear);
  const run = () => {
    clear(signedIn);
    clearClips().catch(() => undefined);
    onDone?.();
  };
  return <Deletion icon={Trash2} name={t.forget} sure={t.forgetSure} note={signedIn && profile.forgetAccount} row={row} run={run} />;
}

/** Deletes the account and what it holds; the device keeps its results. */
export function RemoveAccount() {
  const p = useT().profile;
  return <Deletion icon={UserX} name={p.remove} sure={p.removeSure} note={p.removeNote} row run={deleteAccount} />;
}
