import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KeepVoice } from "@/components/KeepVoice";
import { ToneLine } from "@/components/ToneStaff";
import { useT } from "@/i18n";
import { clearClips, loadClips, type Clip, type Pair } from "@/lib/clips";
import { DEMO_SENTENCES } from "@/lib/demoData";
import { daysLeft, dueKeys, dueSentence, keyOf, useProgress, type HardSyllable } from "@/lib/progress";
import { toSyllables } from "@/lib/pronunciation";
import { loadLibrary } from "@/lib/sentenceLibrary";
import { toneShape } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { useSession, type TutorLanguage } from "@/store/session";

const UZ_MONTHS = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];

/** Browsers write Uzbek dates as "M12 24", so those are spelled here. */
const shortDate = (d: Date, language: TutorLanguage) =>
  language === "uz"
    ? `${d.getDate()}-${UZ_MONTHS[d.getMonth()]}`
    : d.toLocaleDateString(language, { day: "numeric", month: "short" });

/**
 * What has changed since the first attempt, and what to say again today. A
 * hard syllable comes back the next day, then after longer and longer pauses
 * as it stays right.
 */
export function ChangeStage({ onPractise }: { onPractise: () => void }) {
  const t = useT().change;
  const language = useSession((s) => s.uiLanguage);
  const setSentenceId = useSession((s) => s.setSentenceId);
  const setCustomSentence = useSession((s) => s.setCustomSentence);
  const syllables = useProgress((s) => s.syllables);
  const clear = useProgress((s) => s.clear);
  const [clips, setClips] = useState<Map<string, Pair>>(new Map());
  const [asking, setAsking] = useState(false);
  const keep = useProgress((s) => s.keepVoice);
  useEffect(() => {
    if (keep) loadClips().then(setClips, () => undefined);
    else setClips(new Map());
  }, [keep]);

  // A learner's own sentence can be gone; its syllables have nowhere to come back in.
  const sentences = useMemo(() => [...DEMO_SENTENCES, ...loadLibrary()], []);
  const reachable = useMemo(() => new Set(sentences.flatMap((s) => toSyllables(s.hanzi).map(keyOf))), [sentences]);
  const due = dueKeys(syllables).filter((k) => reachable.has(k));
  const all = Object.entries(syllables).sort(([, a], [, b]) => daysLeft(a) - daysLeft(b));
  const day = (at: number) => shortDate(new Date(at), language);

  const start = () => {
    const sentence = dueSentence(sentences, syllables);
    if (sentence && "meanings" in sentence) setSentenceId(sentence.id);
    else if (sentence) setCustomSentence(sentence);
    onPractise();
  };

  return (
    <div className="container py-8 sm:py-12">
      <div className="max-w-4xl mx-auto">
        <h1 className="font-stamp text-3xl sm:text-5xl leading-tight">{t.title}</h1>

        <section className="clinical-card p-5 sm:p-8 mt-6 sm:mt-8" aria-label={t.today}>
          {all.length === 0 ? (
            <>
              <p className="text-lg leading-relaxed max-w-prose">{t.empty}</p>
              <Button size="lg" className="mt-6" onClick={onPractise}>
                {t.emptyGo} <ArrowRight className="h-4 w-4" />
              </Button>
            </>
          ) : due.length > 0 ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="min-w-0">
                <h2 className="font-stamp text-xl sm:text-2xl">{t.waiting(due.length)}</h2>
                <p className="mt-3 font-cjk text-3xl leading-snug tracking-wide">{due.slice(0, 12).map((k) => syllables[k].char).join(" ")}</p>
              </div>
              <Button size="lg" className="shrink-0" onClick={start}>
                {t.start} <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <Check className="h-6 w-6 text-success shrink-0" aria-hidden />
              <h2 className="font-stamp text-xl sm:text-2xl">{t.restToday}</h2>
            </div>
          )}
        </section>

        {all.length > 0 && (
          <>
            <h2 className="font-stamp text-xl sm:text-2xl mt-10 mb-4">{t.syllables}</h2>
            <ul className="grid gap-4 md:grid-cols-2">
              {all.map(([key, s]) => (
                <Row key={key} syllable={s} returns={reachable.has(key)} clips={clips.get(key)} day={day} />
              ))}
            </ul>
          </>
        )}

        <div className="mt-10 pt-6 border-t border-line flex flex-col gap-6">
          <KeepVoice />
          {(all.length > 0 || clips.size > 0) &&
            (asking ? (
              <div className="flex flex-wrap gap-3">
                <Button
                  variant="signal"
                  size="sm"
                  onClick={() => {
                    clear();
                    clearClips().catch(() => undefined);
                    setClips(new Map());
                    setAsking(false);
                  }}
                >
                  {t.forgetSure}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setAsking(false)}>
                  {t.cancel}
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAsking(true)}
                className="self-start text-sm text-fg/60 hover:text-fg underline underline-offset-4 decoration-line"
              >
                {t.forget}
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}

function Row({ syllable: s, returns, clips, day }: { syllable: HardSyllable; returns: boolean; clips?: Pair; day: (at: number) => string }) {
  const t = useT().change;
  const [first, last] = [s.list[0], s.list[s.list.length - 1]];
  const changed = s.list.length > 1;
  const left = daysLeft(s);
  return (
    <li className="clinical-card p-5">
      <div className="flex items-center gap-4">
        <span className="font-cjk text-5xl leading-none">{s.char}</span>
        <div className="min-w-0">
          <div className="font-data text-base">{s.pinyin}</div>
          <ToneLine shape={toneShape(s.tone)} width={7} className="h-6 w-10" />
        </div>
        {returns && (
          <div className="ml-auto text-right text-sm text-fg/60">
            {t.dueToday}
            <span className={cn("block", left <= 0 ? "text-fg font-semibold" : "text-fg/80")}>{t.back(left)}</span>
          </div>
        )}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Moment name={changed ? t.before : t.now} result={first} clip={changed ? clips?.first : clips?.last} day={day} />
        {changed && <Moment name={t.now} result={last} clip={clips && clips.last.at !== clips.first.at ? clips.last : undefined} day={day} />}
      </div>
    </li>
  );
}

/** One day's result, to be heard where a recording was kept. */
function Moment({ name, result, clip, day }: { name: string; result: { at: number; ok: boolean }; clip?: Clip; day: (at: number) => string }) {
  const t = useT().change;
  const play = () => {
    const url = URL.createObjectURL(clip!.wav);
    const audio = new Audio(url);
    audio.onended = () => URL.revokeObjectURL(url);
    void audio.play().catch(() => URL.revokeObjectURL(url));
  };
  return (
    <div className="border-t-2 border-fg/80 pt-2">
      <div className="text-sm text-fg/60">
        {name}, {day(result.at)}
      </div>
      <div className={cn("mt-0.5 flex items-center gap-1.5 text-sm font-semibold", result.ok ? "text-success" : "text-signal-600")}>
        {result.ok ? <Check className="h-4 w-4" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
        {result.ok ? t.right : t.wrong}
      </div>
      {clip && (
        <Button variant="outline" size="sm" className="mt-3" onClick={play} aria-label={`${name}, ${day(clip.at)}`}>
          <Play className="h-4 w-4" /> {day(clip.at)}
        </Button>
      )}
    </div>
  );
}
