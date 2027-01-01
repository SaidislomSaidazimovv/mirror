import type { ReactNode } from "react";
import { AudioLines, ChevronDown, Globe, GraduationCap, Languages, Mic, Moon, type LucideIcon } from "lucide-react";
import { AccountCard } from "@/components/AccountCard";
import { ForgetAll, RemoveAccount } from "@/components/ForgetAll";
import { useKeepVoice } from "@/components/KeepVoice";
import { ToneBars } from "@/components/ToneBars";
import { useT } from "@/i18n";
import { L1_LABELS, type L1 } from "@/lib/demoData";
import { dueKeys, useProgress, weakestTone } from "@/lib/progress";
import type { Theme } from "@/lib/theme";
import { useSession, type TutorLanguage } from "@/store/session";

const LANGUAGES: Record<TutorLanguage, string> = { uz: "O'zbek", ru: "Русский", en: "English" };

/** Who is learning, how it is going, and everything they can choose. */
export function ProfileStage() {
  const t = useT();
  const p = t.profile;
  const s = useSession();
  const [keep, setKeep] = useKeepVoice();
  return (
    <div className="container py-8 sm:py-12">
      <div className="max-w-5xl mx-auto">
        <h1 className="font-stamp text-3xl sm:text-5xl leading-tight">{p.title}</h1>
        <div className="mt-6 sm:mt-8 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-2 gap-4 lg:gap-6 items-start">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:gap-6">
            <AccountCard />
            <Results />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:gap-6">
            <Group name={p.settings}>
              <Row icon={Moon} name={p.theme}>
                <Choice<Theme> name={p.theme} options={p.themes} value={s.theme} onChange={s.setTheme} />
              </Row>
              <Row icon={Globe} name={p.interface}>
                <Choice name={p.interface} options={LANGUAGES} value={s.uiLanguage} onChange={s.setUiLanguage} />
              </Row>
              <Row icon={GraduationCap} name={p.tutor}>
                <Choice name={p.tutor} options={LANGUAGES} value={s.tutorLanguage} onChange={s.setTutorLanguage} />
              </Row>
              <Row icon={Languages} name={t.idle.yourL1}>
                <Choice<L1> name={t.idle.yourL1} options={L1_LABELS} value={s.l1} onChange={s.setL1} />
              </Row>
              <Row icon={Mic} name={p.voice} note={s.canClone ? p.voiceReady : p.notYet} />
              <Row icon={AudioLines} name={p.clips} note={p.clipsNote}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={keep}
                  aria-label={p.clips}
                  onClick={() => setKeep(!keep)}
                  className="group h-11 w-14 shrink-0 grid place-items-center"
                >
                  <span className="block h-7 w-12 rounded-full bg-fg/20 p-1 transition-colors group-aria-checked:bg-fg">
                    <span className="block h-5 w-5 rounded-full bg-bg transition-transform group-aria-checked:translate-x-5" />
                  </span>
                </button>
              </Row>
            </Group>
            <Group name={p.data}>
              <ForgetAll row />
              <RemoveAccount />
            </Group>
          </div>
        </div>
      </div>
    </div>
  );
}

function Results() {
  const p = useT().profile;
  const { tones, sentences, syllables } = useProgress();
  const measured = Object.values(tones).flat();
  const practised = Object.keys(sentences).length;
  return (
    <section className="clinical-card p-5 sm:p-7" aria-label={p.results}>
      <h2 className="font-display font-semibold text-lg">{p.results}</h2>
      {practised + measured.length === 0 ? (
        <p className="mt-4 flex items-start gap-3 text-fg/60 leading-relaxed">
          <Mic className="h-5 w-5 shrink-0 mt-0.5" aria-hidden />
          {p.none}
        </p>
      ) : (
        <>
          <p className="mt-4 mb-6 flex items-end gap-4">
            <span className="font-display font-semibold tracking-tightest text-6xl sm:text-7xl leading-[0.85]">
              {measured.length ? `${Math.round((measured.reduce((a, b) => a + b, 0) / measured.length) * 100)}%` : "—"}
            </span>
            <span className="text-sm leading-snug">
              {p.tones}
              {measured.length > 0 && <span className="block text-fg/60">{p.tonesOf(measured.length)}</span>}
            </span>
          </p>
          <ToneBars tones={tones} weak={weakestTone(tones)} />
          <dl className="mt-6 pt-5 border-t border-line grid grid-cols-2 gap-5">
            <Figure name={p.sentences} value={practised} />
            <Figure name={p.hard} value={Object.keys(syllables).length} note={p.due(dueKeys(syllables).length)} />
          </dl>
        </>
      )}
    </section>
  );
}

function Figure({ name, value, note }: { name: string; value: number; note?: string }) {
  return (
    <div className="flex flex-col">
      <dt className="order-2 mt-1.5 text-sm leading-snug">
        {name}
        {note && <span className="block text-fg/60">{note}</span>}
      </dt>
      <dd className="order-1 font-display font-semibold text-3xl leading-none">{value}</dd>
    </div>
  );
}

function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="clinical-card px-5 sm:px-7 pt-5 sm:pt-7 pb-2" aria-label={name}>
      <h2 className="font-display font-semibold text-lg mb-2">{name}</h2>
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}

function Row({ icon: Icon, name, note, children }: { icon: LucideIcon; name: string; note?: string; children?: ReactNode }) {
  return (
    <div className="min-h-15 py-2 flex items-center gap-3">
      <Icon className="h-5 w-5 shrink-0 text-fg/60" aria-hidden />
      <div className="flex-1 min-w-0 leading-snug">
        {name}
        {note && <span className="block text-sm text-fg/60">{note}</span>}
      </div>
      {children}
    </div>
  );
}

function Choice<T extends string>({ name, options, value, onChange }: { name: string; options: Record<T, string>; value: T; onChange: (v: T) => void }) {
  return (
    <span className="relative shrink-0">
      <select
        aria-label={name}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="appearance-none h-11 pl-3 pr-7 bg-transparent text-right text-base text-fg/70 hover:text-fg cursor-pointer"
      >
        {(Object.keys(options) as T[]).map((k) => (
          <option key={k} value={k}>
            {options[k]}
          </option>
        ))}
      </select>
      <ChevronDown className="absolute right-1 top-1/2 -translate-y-1/2 h-4 w-4 text-fg/60 pointer-events-none" aria-hidden />
    </span>
  );
}
