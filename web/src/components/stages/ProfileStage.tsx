import type { ReactNode } from "react";
import { AudioLines, Globe, GraduationCap, Languages, MessageSquareText, Mic, Repeat, type LucideIcon } from "lucide-react";
import { AccountCard } from "@/components/AccountCard";
import { ForgetAll } from "@/components/ForgetAll";
import { KeepVoice } from "@/components/KeepVoice";
import { useT } from "@/i18n";
import { L1_LABELS, type L1 } from "@/lib/demoData";
import { dueKeys, useProgress } from "@/lib/progress";
import { cn } from "@/lib/utils";
import { useSession, type TutorLanguage } from "@/store/session";

const LANGUAGES: Record<TutorLanguage, string> = { uz: "O'zbek", ru: "Русский", en: "English" };

/** The learner's results at a glance and everything they can choose. */
export function ProfileStage() {
  const t = useT();
  const p = t.profile;
  const { tones, sentences, syllables } = useProgress();
  const s = useSession();
  const measured = Object.values(tones).flat();
  const practised = Object.keys(sentences).length;

  return (
    <div className="container py-8 sm:py-12">
      <div className="max-w-4xl mx-auto">
        <h1 className="font-stamp text-3xl sm:text-5xl leading-tight">{p.title}</h1>

        <AccountCard />

        <section className="clinical-card p-5 sm:p-8 mt-4" aria-label={p.results}>
          <h2 className="font-stamp text-xl sm:text-2xl">{p.results}</h2>
          {practised + measured.length === 0 ? (
            <p className="mt-4 flex items-start gap-3 text-fg/60 leading-relaxed">
              <Mic className="h-5 w-5 shrink-0 mt-0.5" aria-hidden />
              {p.none}
            </p>
          ) : (
            <dl className="mt-5 grid gap-6 sm:grid-cols-3">
              <Figure icon={MessageSquareText} name={p.sentences} value={practised} />
              <Figure
                icon={AudioLines}
                name={p.tones}
                value={measured.length ? `${Math.round((measured.reduce((a, b) => a + b, 0) / measured.length) * 100)}%` : "—"}
                note={measured.length ? p.tonesOf(measured.length) : undefined}
              />
              <Figure icon={Repeat} name={p.hard} value={Object.keys(syllables).length} note={p.due(dueKeys(syllables).length)} />
            </dl>
          )}
        </section>

        <section className="clinical-card p-5 sm:p-8 mt-4" aria-label={p.settings}>
        <h2 className="font-stamp text-xl sm:text-2xl mb-3">{p.settings}</h2>
        <Setting icon={Globe} name={p.interface}>
          <Choice name={p.interface} options={LANGUAGES} value={s.uiLanguage} onChange={s.setUiLanguage} />
        </Setting>
        <Setting icon={GraduationCap} name={p.tutor}>
          <Choice name={p.tutor} options={LANGUAGES} value={s.tutorLanguage} onChange={s.setTutorLanguage} />
        </Setting>
        <Setting icon={Languages} name={t.idle.yourL1}>
          <Choice<L1> name={t.idle.yourL1} options={L1_LABELS} value={s.l1} onChange={s.setL1} />
        </Setting>
        <Setting icon={Mic} name={p.voice}>
          <p className="text-sm text-fg/60 sm:max-w-sm">
            {!s.canClone && <span className="block font-semibold text-fg">{p.notYet}</span>}
            {s.canClone ? p.voiceReady : p.voiceNow}
          </p>
        </Setting>
        <div className="border-t border-line pt-6 flex flex-col gap-6">
          <KeepVoice />
          <ForgetAll />
        </div>
        </section>
      </div>
    </div>
  );
}

function Figure({ icon: Icon, name, value, note }: { icon: LucideIcon; name: string; value: string | number; note?: string }) {
  return (
    <div className="flex flex-col border-t-2 border-fg/80 pt-3">
      <dt className="order-2 text-sm">
        {name}
        {note && <span className="block text-fg/60">{note}</span>}
      </dt>
      <dd className="order-1 flex items-center justify-between font-stamp text-4xl leading-none mb-2">
        {value}
        <Icon className="h-6 w-6 text-fg/60" aria-hidden />
      </dd>
    </div>
  );
}

function Setting({ icon: Icon, name, children }: { icon: LucideIcon; name: string; children: ReactNode }) {
  return (
    <div className="border-t border-line py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-center gap-3 font-semibold">
        <Icon className="h-5 w-5 shrink-0 text-fg/60" aria-hidden />
        {name}
      </div>
      {children}
    </div>
  );
}

function Choice<T extends string>({ name, options, value, onChange }: { name: string; options: Record<T, string>; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={name} className="inline-flex self-start border border-line p-0.5">
      {(Object.keys(options) as T[]).map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={k === value}
          onClick={() => onChange(k)}
          className={cn("h-11 px-3 sm:px-4 text-sm transition-colors", k === value ? "bg-fg text-bg" : "text-fg/70 hover:text-fg")}
        >
          {options[k]}
        </button>
      ))}
    </div>
  );
}
