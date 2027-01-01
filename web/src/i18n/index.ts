import { useSession, type TutorLanguage } from "@/store/session";
import { en } from "@/i18n/en";
import { ru } from "@/i18n/ru";
import { uz } from "@/i18n/uz";
import type { Stage } from "@/store/session";
import type { MismatchKind } from "@/lib/pronunciation";
import type { Theme } from "@/lib/theme";
import type { Topic } from "@/data/sentences";

type Pair = [string, string];
/** Indexed by tone number; 0 is the neutral tone. */
type ByTone = [string, string, string, string, string];

/** Every word the interface shows. A missing one fails the type check. */
export interface Dictionary {
  common: Record<"you" | "model" | "modelVoice" | "explain" | "language" | "close" | "cancel" | "fault" | "reset" | "home", string> & { tones: ByTone };
  stage: Record<Stage, string>;
  steps: Record<"label" | "speak" | "diagnose" | "golden" | "mirror", string>;
  mic: Record<"denied" | "failed" | "help", string>;
  idle: Record<
    | "start" | "tap" | "press" | "toSpeak" | "capture" | "recapture" | "camera"
    | "yourL1" | "bodyNeeded" | "bodyFailed" | "bodyStock" | "bodyOwn" | "how",
    string
  > & { voice: Record<"none" | "failed" | "stock" | "own", string>; howSteps: Pair[] };
  sentence: Record<"yours" | "toDefaults" | "previous" | "next", string> & { sandhi: (char: string) => string };
  library: Record<"open" | "title" | "intro" | "all" | "custom" | "mine" | "remove", string> & {
    topics: Record<Topic, string>;
    level: (n: number) => string;
    practised: (ok: number, of: number) => string;
  };
  custom: Record<
    "badge" | "title" | "intro" | "from" | "mandarin" | "translate" | "translating" | "wait" | "edit" | "use" | "tooLong" | "unavailable" | "network",
    string
  >;
  reference: Record<
    | "back" | "badge" | "short" | "title" | "live" | "cloning" | "usually" | "consent"
    | "start" | "tick" | "stop" | "skip" | "skipNote",
    string
  > & { tap: (seconds: number) => string };
  recording: Record<"live" | "brush" | "ink" | "height" | "thickness" | "stop" | "release" | "toStop", string>;
  analyzing: Record<"badge" | "working" | "done", string>;
  noSpeech: Record<"title" | "engine" | "retry", string> & { tips: Pair[] };
  diagnosis: Record<
    | "right" | "syllablesMatch" | "whyUnclear" | "whyRight" | "whole" | "targetHeard" | "target" | "heard" | "recording"
    | "hear" | "press" | "toContinue" | "risesBeforeThird" | "syllableDetail" | "noConsonant"
    | "finalUmlaut" | "finalNg" | "finalN",
    string
  > & {
    label: Record<MismatchKind, string>;
    headline: (char: string) => string;
    unclear: (chars: string) => string;
    expected: (at: string, heard: string) => string;
    notHeard: (at: string) => string;
    toneNames: ByTone;
    toneActs: ByTone;
    toneDetail: (name: string, should: string, did: string) => string;
    initialDetail: (cue: string) => string;
    finalDetail: (cue: string) => string;
    initials: Record<string, string>;
  };
  tones: Record<"title" | "measuring" | "light" | "note", string> & {
    verdict: Record<"good" | "unsure" | "off", string>;
    soundedLike: ByTone;
    closerTo: ByTone;
    listen: (char: string) => string;
    summary: (ok: number, of: number) => string;
    unavailable: Record<"mismatch" | "quiet" | "offline", string>;
  };
  work: Record<"mine" | "right" | "both" | "tooShort" | "line" | "hint" | "stop" | "unsure" | "quiet" | "again" | "compare", string> &
    Record<"title" | "say" | "listening" | "good" | "off" | "next", (x: string) => string>;
  tutor: Record<"guide" | "ai" | "library" | "languages" | "working" | "tryThis" | "none", string>;
  golden: Record<
    | "own" | "offer" | "stock" | "missing" | "synthesizing" | "playing" | "ready" | "waitOwn" | "waitStock"
    | "speed" | "unavailable" | "unavailableBody" | "play" | "pause" | "replay" | "retry" | "mirror",
    string
  > & {
    headline: (own: boolean) => Pair;
    speedLabel: (rate: number) => string;
  };
  compare: Record<"title" | "label" | "noVoice" | "st" | "aligned" | "loose" | "quiet", string>;
  mirror: Record<
    | "badge" | "close" | "skip" | "modelFollow" | "model" | "requesting" | "loading" | "loadingModel" | "denied" | "deniedBody" | "without"
    | "offline" | "you" | "notFound" | "matched" | "lock" | "no3d"
    | "match" | "trace" | "modelOpening" | "yours",
    string
  >;
  aloud: Record<
    | "title" | "on" | "off" | "ask" | "private" | "hearing" | "judging" | "silent" | "needVoice" | "still" | "quiet" | "unsure"
    | "other" | "otherSentence" | "toneUnsure" | "sentence" | "close",
    string
  > &
    Record<"good" | "said" | "tone" | "repeat", (x: string) => string>;
  mouth: Record<"title" | "palate" | "tongue" | "play" | "stop" | "whole" | "listen", string> & { all: (pinyin: string) => string; cues: Record<string, string> };
  nav: Record<"label" | "practice" | "mirror" | "change", string>;
  change: Record<
    | "title" | "today" | "start" | "restToday" | "empty" | "emptyGo" | "syllables" | "before" | "now" | "right" | "wrong"
    | "dueToday" | "keep" | "keepNote" | "forget" | "forgetSure" | "cancel",
    string
  > & { waiting: (n: number) => string; back: (days: number) => string };
  profile: Record<
    | "title" | "signIn" | "closed" | "account" | "notYet" | "results" | "sentences" | "tones" | "hard" | "none" | "settings"
    | "interface" | "tutor" | "voice" | "voiceNow" | "voiceReady"
    | "theme" | "data" | "clips" | "clipsNote" | "google" | "mail" | "send" | "failed" | "unreachable" | "retry" | "saved" | "saving" | "notSaved"
    | "signOut" | "remove" | "removeSure" | "removeNote" | "forgetAccount",
    string
  > & { themes: Record<Theme, string>; sent: (email: string) => string; tonesOf: (n: number) => string; due: (n: number) => string };
  /** `parts`: a heading and its paragraphs. */
  privacy: Record<"title" | "updated" | "lead" | "contact" | "contactBody" | "back", string> & { parts: [string, string[]][] };
  /** `agree`: what comes before the link, and the link. */
  welcome: Record<"title" | "lead" | "listen" | "stop" | "start" | "safe" | "line" | "end" | "source", string> & {
    agree: Pair;
    /** One word said before signing in. */
    tryIt: Record<"title" | "press" | "line" | "tone" | "next", string>;
    /** Said, found wrong, set right. */
    story: [Pair, Pair, Pair];
    /** What dā, dá, dǎ and dà mean. */
    tones: { title: string; lead: string; words: [string, string, string, string] };
    mouth: Pair;
    /** Figures from tools/train-tones/README.md, out of a hundred. */
    proof: { title: string; figures: [value: number, what: string][]; note: string };
  };
  resolved: Record<"over" | "seal" | "note" | "next" | "again" | "save", string> & {
    loop: (n: string) => string;
    rows: Record<"speak" | "diagnose" | "tones" | "golden" | "mirror", Pair>;
  };
  practice: Record<"title" | "even" | "collecting" | "go" | "more" | "forget" | "private", string> & {
    count: (n: number) => string;
    weakest: (tone: string) => string;
  };
}

export type UiLanguage = TutorLanguage;
export const DICTIONARIES: Record<UiLanguage, Dictionary> = { uz, ru, en };

export const useT = (): Dictionary => DICTIONARIES[useSession((s) => s.uiLanguage)];
