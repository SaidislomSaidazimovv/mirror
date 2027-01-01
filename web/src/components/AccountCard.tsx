import { useEffect, useState } from "react";
import { CircleCheck, CloudOff, LogOut, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n";
import { signOut, sync } from "@/lib/account";
import { useAccount } from "@/lib/auth";

const STATE = { saved: CircleCheck, saving: RefreshCw, failed: CloudOff };

/** The learner's picture from Google, or the first letter of who they are. */
function Portrait({ picture, letter }: { picture: string | null; letter: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [picture]);
  const look = "h-16 w-16 sm:h-20 sm:w-20 shrink-0 rounded-full";
  return picture && !broken ? (
    <img src={picture} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`${look} object-cover`} />
  ) : (
    <span className={`${look} grid place-items-center bg-fg text-bg font-stamp text-3xl`} aria-hidden>
      {letter}
    </span>
  );
}

/** Whose account this is, and whether the results have reached it. */
export function AccountCard() {
  const p = useT().profile;
  const { email, name, picture, sync: state } = useAccount();
  const State = STATE[state];
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const leave = () => {
    setBusy(true);
    setFailed(false);
    signOut().catch(() => setFailed(true)).finally(() => setBusy(false));
  };
  return (
    <section className="clinical-card p-5 sm:p-7" aria-label={p.account}>
      <div className="flex items-center gap-4 sm:gap-5">
        <Portrait picture={picture} letter={(name ?? email ?? "M").slice(0, 1).toUpperCase()} />
        <div className="min-w-0">
          <h2 className="font-display font-semibold tracking-tight text-xl sm:text-2xl leading-tight [overflow-wrap:anywhere]">{name ?? p.account}</h2>
          <p className="mt-1 text-sm text-fg/70 [overflow-wrap:anywhere]">{email}</p>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="flex items-center gap-2 text-sm min-w-0">
          <State className={`h-5 w-5 shrink-0 ${state === "saved" ? "text-success" : "text-fg/60"}`} aria-hidden />
          {state === "saved" ? p.saved : state === "saving" ? p.saving : p.notSaved}
        </p>
        <div className="flex gap-3">
          {state === "failed" && (
            <Button className="h-11" onClick={() => void sync()}>
              {p.retry}
            </Button>
          )}
          <Button variant="outline" className="h-11" disabled={busy} onClick={leave}>
            <LogOut className="h-4 w-4" aria-hidden />
            {p.signOut}
          </Button>
        </div>
      </div>
      {failed && <p role="alert" className="mt-4 text-sm">{p.unreachable}</p>}
    </section>
  );
}
