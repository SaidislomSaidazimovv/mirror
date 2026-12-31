import type { AuthClient as Client, Session } from "@supabase/auth-js";
import { create } from "zustand";
import { clearClips } from "@/lib/clips";
import { clean, merge, resultsOf, useProgress } from "@/lib/progress";

/**
 * The account Mirror opens with: it keeps the learner's results so that every
 * device shows the same. Recordings never go there.
 * The key is the public one; the database lets a learner reach only their own row.
 */
const URL_ = "https://glfngasafkjiumghjvch.supabase.co";
const KEY = "sb_publishable_AWKhJKetpPX9i92vOELHnw_kTxy1W2q";
const SESSION = "mirror-account";
/** Where Google keeps profile pictures; the content policy lets in no other place. */
const PICTURES = "https://lh3.googleusercontent.com/";
/** Supabase only mails its own team until a mail service is connected. */
const MAIL = import.meta.env.VITE_MAIL_LOGIN === "on";

export interface Ways {
  google: boolean;
  mail: boolean;
}

interface Account {
  email: string | null;
  /** As Google gives them; null for those who came by mail. */
  name: string | null;
  picture: string | null;
  signedIn: boolean;
  /** An earlier sign-in is still being picked up, so it is not known yet. */
  checking: boolean;
  /** Whether what is on this device has reached the account. */
  sync: "saving" | "saved" | "failed";
  /** Coming back from Google or from the link in the mail did not work. */
  failed: boolean;
}

/** The learner has just come back from Google or from the link in the mail. */
const query = new URLSearchParams(window.location.search);
export const returning = query.has("code") || query.has("error_description");

type AuthClient = InstanceType<typeof Client>;
let client: Promise<AuthClient> | null = null;

function known(): boolean {
  try {
    return localStorage.getItem(SESSION) !== null;
  } catch {
    return false; // storage is blocked in this browser
  }
}

export const useAccount = create<Account>(() => ({
  email: null, name: null, picture: null, signedIn: false, checking: returning || known(), sync: "saving", failed: false,
}));

function auth(): Promise<AuthClient> {
  client ??= import("@supabase/auth-js").then(({ AuthClient }) => {
    const c = new AuthClient({
      url: `${URL_}/auth/v1`,
      headers: { apikey: KEY },
      storageKey: SESSION,
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    });
    // Calling the client inside this callback would lock it, hence the timeout.
    c.onAuthStateChange((_, session) => void setTimeout(() => entered(session)));
    return c;
  });
  client.catch(() => (client = null));
  return client;
}

/** Which ways of signing in are open right now. Throws when the server is out of reach. */
export async function ways(): Promise<Ways> {
  const r = await fetch(`${URL_}/auth/v1/settings`, { headers: { apikey: KEY }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`settings ${r.status}`);
  const { external } = await r.json();
  return { google: external?.google === true, mail: MAIL && external?.email === true };
}

const back = () => `${window.location.origin}/`;

export async function withGoogle(): Promise<void> {
  const { error } = await (await auth()).signInWithOAuth({ provider: "google", options: { redirectTo: back() } });
  if (error) throw error;
}

export async function withMail(email: string): Promise<void> {
  const { error } = await (await auth()).signInWithOtp({ email, options: { emailRedirectTo: back() } });
  if (error) throw error;
}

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

let user: string | null = null;

function entered(session: Session | null) {
  // Without a connection an old session cannot be renewed; it is kept, and so is the learner's way in.
  const about = session?.user.user_metadata ?? {};
  useAccount.setState({
    signedIn: !!session || known(),
    checking: false,
    email: session?.user.email ?? null,
    name: typeof about.full_name === "string" && about.full_name.trim() ? about.full_name.trim() : null,
    picture: typeof about.avatar_url === "string" && about.avatar_url.startsWith(PICTURES) ? about.avatar_url : null,
  });
  const next = session?.user.id ?? null;
  if (next && next !== user) void sync();
  user = next;
}

/** Picks up an earlier sign-in. Loads nothing for those who have no account. */
export function startAccount(): () => void {
  if (returning || known())
    auth()
      .then((c) => c.initialize())
      .then(({ error }) => {
        if (!returning) return;
        useAccount.setState({ failed: !!error || query.has("error_description") });
        // Neither the one-time code nor the error should stay in the address.
        window.history.replaceState(null, "", "/");
      })
      .catch(() => useAccount.setState({ failed: returning, checking: false }));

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
    stop();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", seen);
    window.removeEventListener("online", online);
  };
}
