import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n";
import { deleteAccount, signOut, sync, useAccount, ways, withGoogle, withMail, type Ways } from "@/lib/account";

/** Signing in, which is optional, and what the account holds. */
export function AccountCard() {
  const p = useT().profile;
  const signedIn = useAccount((s) => s.signedIn);
  return (
    <section className="clinical-card p-5 sm:p-8 mt-4" aria-label={p.account}>
      <h2 className="font-stamp text-xl sm:text-2xl">{p.account}</h2>
      {signedIn ? <SignedIn /> : <SignIn />}
    </section>
  );
}

function SignIn() {
  const p = useT().profile;
  const [open, setOpen] = useState<Ways | "asking" | "unreachable">("asking");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"ready" | "busy" | "sent" | "failed">("ready");
  const cameBack = useAccount((s) => s.failed);

  const ask = useCallback(() => {
    setOpen("asking");
    ways().then(setOpen, () => setOpen("unreachable"));
  }, []);
  useEffect(ask, [ask]);

  const run = (job: () => Promise<void>, then: "busy" | "sent") => {
    setState("busy");
    useAccount.setState({ failed: false });
    job().then(() => setState(then), () => setState("failed"));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(() => withMail(email.trim()), "sent");
  };

  if (open === "asking") return <p className="mt-3 text-sm text-fg/60">{p.accountBody}</p>;
  if (open === "unreachable")
    return (
      <>
        <p className="mt-3 text-sm">{p.unreachable}</p>
        <p className="mt-1 text-sm text-fg/60">{p.accountBody}</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={ask}>
          {p.retry}
        </Button>
      </>
    );
  if (!open.google && !open.mail)
    return (
      <>
        <p className="mt-3 text-sm font-semibold">{p.notYet}</p>
        <p className="mt-1 text-sm text-fg/60">{p.accountBody}</p>
      </>
    );
  return (
    <>
      <p className="mt-3 leading-relaxed">{p.why}</p>
      <p className="mt-1 text-sm text-fg/60 leading-relaxed">{p.stored}</p>
      <div className="mt-5 flex flex-col gap-5">
        {open.google && (
          <Button className="self-start" disabled={state === "busy"} onClick={() => run(withGoogle, "busy")}>
            {p.google}
          </Button>
        )}
        {open.mail && state !== "sent" && (
          <form onSubmit={submit} className="max-w-md">
            <label htmlFor="account-email" className="text-sm font-semibold">
              {p.mail}
            </label>
            <div className="mt-2 flex flex-col sm:flex-row gap-2">
              <input
                id="account-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 min-w-0 shrink-0 sm:shrink sm:flex-1 border border-line bg-bg px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fg"
              />
              <Button type="submit" variant="outline" disabled={state === "busy"}>
                {p.send}
              </Button>
            </div>
          </form>
        )}
      </div>
      <p role="status" className="mt-4 text-sm empty:hidden">
        {state === "sent" ? p.sent(email.trim()) : state === "failed" || cameBack ? p.failed : ""}
      </p>
    </>
  );
}

function SignedIn() {
  const t = useT();
  const p = t.profile;
  const { email, sync: state } = useAccount();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = (job: () => Promise<void>) => {
    setBusy(true);
    setFailed(false);
    job().catch(() => setFailed(true)).finally(() => setBusy(false));
  };
  return (
    <>
      <p className="mt-3 font-semibold break-words">{email}</p>
      <p role="status" className="mt-1 text-sm text-fg/60">
        {state === "saved" ? p.saved : state === "saving" ? p.saving : p.notSaved}
      </p>
      <p className="mt-1 text-sm text-fg/60 leading-relaxed">{p.stored}</p>
      {asking && <p className="mt-5 text-sm">{p.removeNote}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {asking ? (
          <>
            <Button variant="signal" size="sm" disabled={busy} onClick={() => run(deleteAccount)}>
              {p.removeSure}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setAsking(false)}>
              {t.change.cancel}
            </Button>
          </>
        ) : (
          <>
            {state === "failed" && (
              <Button size="sm" onClick={() => void sync()}>
                {p.retry}
              </Button>
            )}
            <Button variant="outline" size="sm" disabled={busy} onClick={() => run(signOut)}>
              {p.signOut}
            </Button>
            <button
              type="button"
              onClick={() => setAsking(true)}
              className="text-sm text-fg/60 hover:text-fg underline underline-offset-4 decoration-line"
            >
              {p.remove}
            </button>
          </>
        )}
      </div>
      {failed && <p role="alert" className="mt-4 text-sm">{p.unreachable}</p>}
    </>
  );
}
