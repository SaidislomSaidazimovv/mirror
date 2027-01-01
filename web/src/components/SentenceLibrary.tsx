import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TOPICS, type Topic } from "@/data/sentences";
import { useT } from "@/i18n";
import { meaningIn, useActiveSentence } from "@/lib/activeSentence";
import { DEMO_SENTENCES, type DemoSentence } from "@/lib/demoData";
import { useProgress } from "@/lib/progress";
import { loadLibrary, removeLibraryEntry, type LibraryEntry } from "@/lib/sentenceLibrary";
import { cn } from "@/lib/utils";
import { useSession } from "@/store/session";

interface Props {
  open: boolean;
  onClose: () => void;
  onNew: () => void;
}

/** Every sentence to practise: the built-in ones by topic and level, and the
 *  learner's own on top. */
export function SentenceLibrary({ open, onClose, onNew }: Props) {
  const t = useT();
  const active = useActiveSentence();
  const setSentenceId = useSession((s) => s.setSentenceId);
  const setCustomSentence = useSession((s) => s.setCustomSentence);
  const [topic, setTopic] = useState<Topic | null>(null);
  const [mine, setMine] = useState<LibraryEntry[]>([]);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setMine(loadLibrary());
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !panel.current) return;
      // Tab stays inside the dialog.
      const stops = panel.current.querySelectorAll<HTMLElement>("button");
      const [first, last] = [stops[0], stops[stops.length - 1]];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus();
    };
  }, [open, onClose]);

  const pick = (action: () => void) => {
    action();
    onClose();
  };
  const shown = DEMO_SENTENCES.filter((s) => !topic || s.topic === topic);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/30 dark:bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={t.library.title}
            tabIndex={-1}
            initial={{ y: 24 }}
            animate={{ y: 0 }}
            exit={{ y: 12 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-4xl bg-surface rounded-t-xl sm:rounded-xl shadow-4 h-[88vh] flex flex-col outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 sm:px-8 pt-5 sm:pt-7 pb-4 border-b border-line">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-stamp text-2xl leading-tight">{t.library.title}</h2>
                  <p className="font-data text-sm text-fg/60 mt-1">{t.library.intro}</p>
                </div>
                <button type="button" onClick={onClose} className="p-3 -m-3 text-fg/60 hover:text-fg" aria-label={t.common.close}>
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {[null, ...TOPICS].map((name) => (
                  <button
                    key={name ?? "all"}
                    type="button"
                    aria-pressed={topic === name}
                    onClick={() => setTopic(name)}
                    className={cn(
                      "font-stamp text-sm h-10 px-3 border transition-colors",
                      topic === name ? "bg-fg text-bg border-fg" : "border-line text-fg/70 hover:text-fg hover:border-fg/30"
                    )}
                  >
                    {name ? t.library.topics[name] : t.library.all}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-8 py-5 space-y-7">
              <div className="space-y-3">
                <Button variant="outline" size="sm" onClick={() => pick(onNew)}>
                  <Plus className="h-4 w-4" /> {t.library.custom}
                </Button>
                {mine.length > 0 && (
                  <Group title={t.library.mine}>
                    {mine.map((s) => (
                      <div key={s.id} className="relative">
                        <Item sentence={s} active={active.id === s.id} onPick={() => pick(() => setCustomSentence(s))} />
                        <button
                          type="button"
                          onClick={() => setMine(removeLibraryEntry(s.id))}
                          className="absolute right-1 bottom-1 p-2.5 bg-surface text-fg/60 hover:text-signal-600"
                          aria-label={`${t.library.remove}: ${s.hanzi}`}
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    ))}
                  </Group>
                )}
              </div>
              {([1, 2, 3] as const).map((level) => (
                <Group key={level} title={t.library.level(level)}>
                  {shown
                    .filter((s) => s.level === level)
                    .map((s) => (
                      <Item
                        key={s.id}
                        sentence={s}
                        topic={topic ? undefined : t.library.topics[s.topic]}
                        active={active.id === s.id}
                        onPick={() => pick(() => setSentenceId(s.id))}
                      />
                    ))}
                </Group>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="font-stamp text-base text-fg/70 mb-2">{title}</h3>
      <div className="grid grid-cols-[minmax(0,1fr)] sm:grid-cols-2 gap-2">{children}</div>
    </section>
  );
}

function Item({ sentence, topic, active, onPick }: { sentence: DemoSentence; topic?: string; active: boolean; onPick: () => void }) {
  const t = useT();
  const language = useSession((s) => s.uiLanguage);
  const score = useProgress((s) => s.sentences[sentence.hanzi]);
  return (
    <button
      type="button"
      onClick={onPick}
      aria-current={active || undefined}
      className={cn(
        "w-full h-full text-left border p-3 sm:p-4 transition-colors hover:border-fg/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal",
        active ? "border-fg" : "border-line"
      )}
    >
      <span className="flex items-start justify-between gap-3">
        <span lang="zh" className="font-cjk text-xl leading-snug">
          {sentence.hanzi}
        </span>
        {active && <Check className="h-4 w-4 mt-1.5 shrink-0" aria-hidden />}
      </span>
      <span className="block font-data text-sm text-fg/60 mt-1">{sentence.pinyin}</span>
      <span className="block text-sm text-fg/80 mt-1.5 pr-8">{meaningIn(sentence, language)}</span>
      {(topic || (score && score.of > 0)) && (
        <span className="mt-2.5 flex flex-wrap items-center gap-2">
          {topic && <Badge>{topic}</Badge>}
          {score && score.of > 0 && (
            <span className={cn("text-sm", score.ok === score.of ? "text-success" : "text-fg/70")}>
              {t.library.practised(score.ok, score.of)}
            </span>
          )}
        </span>
      )}
    </button>
  );
}
