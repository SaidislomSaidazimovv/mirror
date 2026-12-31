import { useEffect, useState } from "react";
import { CircleCheck, CloudOff, LogOut, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n";
import { deleteAccount, signOut, sync } from "@/lib/account";
import { useAccount } from "@/lib/auth";

const STATE = { saved: CircleCheck, saving: RefreshCw, failed: CloudOff };

/** The learner's picture from Google, or the first letter of who they are. */
function Portrait({ picture, letter }: { picture: string | null; letter: string }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [picture]);
  const look = "h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-full";
  return picture && !broken ? (
    <img src={picture} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`${look} object-cover`} />
  ) : (
    <span className={`${look} grid place-items-center bg-fg text-bg font-stamp text-2xl`} aria-hidden>
      {letter}
    </span>
  );
}

/** Whose account this is and what it holds. */
export function AccountCard() {
  const t = useT();
  const p = t.profile;
  const { email, name, picture, sync: state } = useAccount();
  const State = STATE[state];
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = (job: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    job().catch(() => setFailed(true)).finally(() => setBusy(false));
  };
  return (
    <section className="clinical-card p-5 sm:p-8 mt-6 sm:mt-8" aria-label={p.account}>
      <div className="flex items-center gap-4">
        <Portrait picture={picture} letter={(name ?? email ?? "M").slice(0, 1).toUpperCase()} />
        <div className="min-w-0">
          <h2 className="font-stamp text-xl sm:text-2xl [overflow-wrap:anywhere]">{name ?? p.account}</h2>
          <p className="text-fg/70 [overflow-wrap:anywhere]">{email}</p>
        </div>
      </div>
      <p role="status" className="mt-5 flex items-start gap-2 text-sm">
        <State className={`h-5 w-5 shrink-0 ${state === "saved" ? "text-success" : "text-fg/60"}`} aria-hidden />
        <span>{state === "saved" ? p.saved : state === "saving" ? p.saving : p.notSaved}</span>
      </p>
      <p className="mt-2 text-sm text-fg/60 leading-relaxed">{p.stored}</p>
      {asking && <p className="mt-5 text-sm">{p.removeNote}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {asking ? (
          <>
            <Button variant="signal" className="h-11" disabled={busy} onClick={() => run(deleteAccount)}>
              {p.removeSure}
            </Button>
            <Button variant="outline" className="h-11" onClick={() => setAsking(false)}>
              {t.change.cancel}
            </Button>
          </>
        ) : (
          <>
            {state === "failed" && (
              <Button className="h-11" onClick={() => void sync()}>
                {p.retry}
              </Button>
            )}
            <Button variant="outline" className="h-11" disabled={busy} onClick={() => run(signOut)}>
              <LogOut className="h-4 w-4" aria-hidden />
              {p.signOut}
            </Button>
            <button
              type="button"
              onClick={() => setAsking(true)}
              className="inline-flex items-center gap-2 min-h-11 px-1 text-sm text-fg/60 hover:text-fg underline underline-offset-4 decoration-line"
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden />
              {p.remove}
            </button>
          </>
        )}
      </div>
      {failed && <p role="alert" className="mt-4 text-sm">{p.unreachable}</p>}
    </section>
  );
}
