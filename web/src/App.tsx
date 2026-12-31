import { lazy, Suspense, useEffect } from "react";
import { PlainHeader } from "@/components/Header";
import { Welcome } from "@/components/Welcome";
import { returning, startAuth, useAccount } from "@/lib/auth";
import { useSession } from "@/store/session";

/** The app is many times larger than the first page, which must open fast on any phone. */
const Practice = lazy(() => import("@/Practice"));

/** Mirror opens to those who have signed in; others see what it is and the way in. */
export default function App() {
  useEffect(startAuth, []);
  const { signedIn, checking } = useAccount();
  const language = useSession((s) => s.uiLanguage);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  // An earlier sign-in is trusted while it is being picked up, so nothing flickers.
  if (signedIn || (checking && !returning))
    return (
      <Suspense fallback={<PlainHeader />}>
        <Practice />
      </Suspense>
    );
  return checking ? <PlainHeader /> : <Welcome />;
}
