import type { Session } from "@supabase/auth-js";
import { auth, KEY, URL_, useAccount } from "@/lib/auth";
import { clearClips } from "@/lib/clips";
import { clean, merge, resultsOf, useProgress } from "@/lib/progress";

/**
 * What the account keeps: the learner's results, so that every device shows
 * the same. Recordings never go there.
 */

/** Leaves the results on this device; the next sign-in of someone else replaces them. */
export async function signOut(): Promise<void> {
  const { error } = await (await auth()).signOut({ scope: "local" });
  if (error) throw error;
}

/** Deletes the account and what it holds. What is on this device stays. */
export async function deleteAccount(): Promise<void> {
  const c = await auth();
  const { data } = await c.getSession();
  if (!data.session) throw new Error("no session");
  await rest(data.session, "rpc/delete_account", { method: "POST", body: "{}" });
  useProgress.setState({ owner: null });
  await c.signOut({ scope: "local" });
}

async function rest(session: Session, path: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    signal: AbortSignal.timeout(15_000),
    headers: { apikey: KEY, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json", ...init.headers },
  });
  if (!r.ok) throw new Error(`${path} ${r.status}`);
  return r;
}

let running: Promise<void> | null = null;
let again = false;
/** The results as they were last written by the sync itself. */
let own: unknown = null;

/** Merges this device with the account and writes the result to both. */
export function sync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await once();
    } while (again);
  })().finally(() => (running = null));
  return running;
}

async function once(): Promise<void> {
  const { data } = await (await auth()).getSession();
  const session = data.session;
  if (!session) return;
  useAccount.setState({ sync: "saving" });
  try {
    const user = session.user.id;
    const rows = await (await rest(session, `progress?select=data&user_id=eq.${user}`)).json();
    const theirs = clean(rows[0]?.data);
    const here = useProgress.getState();
    // Results of another learner on a shared device must not end up in this account.
    const stranger = here.owner !== null && here.owner !== user;
    if (stranger) await clearClips().catch(() => undefined);
    const now = stranger ? theirs : merge(resultsOf(useProgress.getState()), theirs);
    own = now.tones;
    useProgress.setState({ ...now, owner: user, ...(stranger && { keepVoice: false }) });
    await rest(session, "progress", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ user_id: user, data: now, updated_at: new Date().toISOString() }),
    });
    if (!again) useAccount.setState({ sync: "saved" });
  } catch {
    useAccount.setState({ sync: "failed" });
  }
}

/** Keeps this device and the account the same for as long as the app is open. */
export function startSync(): () => void {
  if (useAccount.getState().user) void sync();
  const leave = useAccount.subscribe((s, before) => {
    if (s.user && s.user !== before.user) void sync();
  });
  let timer = 0;
  const later = (ms: number) => {
    if (!useAccount.getState().signedIn) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => void sync(), ms);
  };
  const stop = useProgress.subscribe((s, before) => {
    if (s.tones !== own && (s.tones !== before.tones || s.sentences !== before.sentences)) later(1000);
  });
  const seen = () => document.visibilityState === "visible" && later(0);
  const online = () => later(0);
  document.addEventListener("visibilitychange", seen);
  window.addEventListener("online", online);
  return () => {
    leave();
    stop();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", seen);
    window.removeEventListener("online", online);
  };
}
