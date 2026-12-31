import type { AuthClient as Client, Session } from "@supabase/auth-js";
import { create } from "zustand";

/**
 * Who is signed in, and the ways in. Kept apart from lib/account.ts, which
 * needs most of the app, so that the first page stays small.
 * The key is the public one; the database lets a learner reach only their own row.
 */
export const URL_ = "https://glfngasafkjiumghjvch.supabase.co";
export const KEY = "sb_publishable_AWKhJKetpPX9i92vOELHnw_kTxy1W2q";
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
  /** The learner's id; null also while an old session cannot be renewed. */
  user: string | null;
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
  user: null, email: null, name: null, picture: null, signedIn: false, checking: returning || known(), sync: "saving", failed: false,
}));

export function auth(): Promise<AuthClient> {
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

function entered(session: Session | null) {
  const about = session?.user.user_metadata ?? {};
  // Without a connection an old session cannot be renewed; it is kept, and so is the learner's way in.
  useAccount.setState({
    signedIn: !!session || known(),
    checking: false,
    user: session?.user.id ?? null,
    email: session?.user.email ?? null,
    name: typeof about.full_name === "string" && about.full_name.trim() ? about.full_name.trim() : null,
    picture: typeof about.avatar_url === "string" && about.avatar_url.startsWith(PICTURES) ? about.avatar_url : null,
  });
}

/** Picks up an earlier sign-in. Loads nothing for those who have no account. */
export function startAuth(): void {
  if (!returning && !known()) return;
  auth()
    .then((c) => c.initialize())
    .then(({ error }) => {
      if (!returning) return;
      useAccount.setState({ failed: !!error || query.has("error_description") });
      // Neither the one-time code nor the error should stay in the address.
      window.history.replaceState(null, "", "/");
    })
    .catch(() => useAccount.setState({ failed: returning, checking: false }));
}
