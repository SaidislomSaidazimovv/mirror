import { useEffect } from "react";
import { LanguageSelect, Wordmark } from "@/components/Header";
import { useT } from "@/i18n";
import { useSession } from "@/store/session";

const ISSUES = "https://github.com/SaidislomSaidazimovv/mirror/issues";

/** /privacy: what happens to a learner's data. Google asks for this address
 *  before it lets everyone sign in. Keep it true when a service changes. */
export function Privacy() {
  const p = useT().privacy;
  const language = useSession((s) => s.uiLanguage);
  useEffect(() => {
    document.title = `${p.title} · Mirror`;
    document.documentElement.lang = language;
  }, [p, language]);
  return (
    <div className="min-h-screen bg-bg text-fg">
      <header className="border-b border-line">
        <div className="container flex items-center justify-between h-14">
          <Wordmark />
          <LanguageSelect />
        </div>
      </header>
      <main className="container py-8 sm:py-12">
        <article className="max-w-[42rem] mx-auto leading-relaxed">
          <h1 className="font-stamp text-3xl sm:text-5xl leading-tight break-words">{p.title}</h1>
          <p className="mt-2 text-sm text-fg/60">{p.updated}</p>
          <p className="mt-6 text-lg">{p.lead}</p>
          {p.parts.map(([name, body]) => (
            <section key={name} className="mt-8 border-t border-line pt-6">
              <h2 className="font-stamp text-xl sm:text-2xl">{name}</h2>
              {body.map((text) => (
                <p key={text} className="mt-3">{text}</p>
              ))}
            </section>
          ))}
          <section className="mt-8 border-t border-line pt-6">
            <h2 className="font-stamp text-xl sm:text-2xl">{p.contact}</h2>
            <p className="mt-3">{p.contactBody}</p>
            <p className="mt-3">
              <a href={ISSUES} className="underline underline-offset-4">GitHub</a>
            </p>
          </section>
          <p className="mt-10">
            <a href="/" className="underline underline-offset-4">{p.back}</a>
          </p>
        </article>
      </main>
    </div>
  );
}
