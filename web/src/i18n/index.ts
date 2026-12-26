import { useSession, type TutorLanguage } from "@/store/session";
import { en } from "@/i18n/en";
import { ru } from "@/i18n/ru";
import { uz } from "@/i18n/uz";
import type { AsrProvider, Stage } from "@/store/session";
import type { MismatchKind } from "@/lib/pronunciation";
import type { Topic } from "@/data/sentences";

type Pair = [string, string];
/** Indexed by tone number; 0 is the neutral tone. */
type ByTone = [string, string, string, string, string];

/** Every word the interface shows. A missing one fails the type check. */
export interface Dictionary {
  common: Record<"you" | "model" | "modelVoice" | "tagline" | "place" | "language" | "close" | "cancel" | "fault" | "reset" | "home", string> & { tones: ByTone };
  stage: Record<Stage, string>;
  steps: Record<"label" | "speak" | "diagnose" | "golden" | "mirror" | "loops", string>;
  mic: Record<"denied" | "failed" | "help", string>;
  idle: Record<
    | "start" | "captureFirst" | "press" | "toSpeak" | "hold" | "autoStop" | "required" | "capture" | "recapture" | "camera"
    | "yourL1" | "step0" | "headingNeeded" | "headingReady" | "bodyNeeded" | "bodyFailed" | "bodyStock" | "bodyOwn" | "how" | "howCount",
    string
  > & { badge: Record<"required" | "failed" | "stock" | "own", string>; howSteps: Pair[] };
  sentence: Record<"target" | "yours" | "toDefaults" | "previous" | "next", string> & { sandhi: (char: string) => string };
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
    | "back" | "badge" | "short" | "title" | "subtitle" | "only" | "script" | "live" | "cloning" | "usually" | "once" | "consent"
    | "start" | "tick" | "stop" | "hurry" | "skip" | "skipNote",
    string
  > & { tap: (seconds: number) => string };
  recording: Record<"live" | "brush" | "ink" | "height" | "thickness" | "stop" | "release" | "toStop", string>;
  analyzing: Record<"badge" | "working" | "done", string> & { provider: Record<AsrProvider, string> };
  noSpeech: Record<"badge" | "title" | "body" | "engine" | "back" | "retry", string> & { tips: Pair[] };
  diagnosis: Record<
    | "header" | "noMismatch" | "everySyllable" | "caveat" | "whole" | "targetHeard" | "target" | "heard" | "recording" | "measured"
    | "recorded" | "end" | "hear" | "press" | "toContinue" | "risesBeforeThird" | "syllableDetail" | "noConsonant"
    | "finalUmlaut" | "finalNg" | "finalN",
    string
  > & {
    label: Record<MismatchKind | "none", string>;
    headline: (char: string) => string;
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
  tutor: Record<"guide" | "ai" | "library" | "languages" | "working" | "tryThis" | "live" | "offline" | "written" | "none" | "lang", string>;
  golden: Record<
    | "own" | "stock" | "voiceId" | "missing" | "synthesizing" | "playing" | "ready" | "waitOwn" | "waitStock" | "awaiting" | "prerendered"
    | "speed" | "clone" | "stockVoice" | "unavailable" | "unavailableBody" | "play" | "pause" | "replay" | "retry" | "mirror",
    string
  > & {
    headline: (own: boolean) => Pair;
    speedLabel: (rate: number) => string;
    atSpeed: (rate: number) => string;
    seconds: (s: string) => string;
  };
  compare: Record<"title" | "label" | "noVoice" | "st" | "aligned" | "loose" | "quiet", string>;
  mirror: Record<
    | "badge" | "close" | "skip" | "modelFollow" | "model" | "requesting" | "loading" | "landmarks" | "denied" | "deniedBody" | "without"
    | "offline" | "you" | "sentence" | "camera" | "openness" | "found" | "notFound" | "initializing" | "matched" | "lock" | "no3d"
    | "match" | "trace" | "modelOpening" | "yours",
    string
  >;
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
