/**
 * The Mirror demo session state machine.
 *
 * Per the dev handover §4, every recording loop walks through:
 *   IDLE → RECORDING → ANALYZING → DIAGNOSIS → GOLDEN_VOICE → MIRROR → RESOLVED
 *
 * State is intentionally global and singleton — there is one demo running
 * at a time, and the components do not need to thread props for it. We
 * also keep the cached reference clone here so cloning happens once per
 * session, not once per attempt.
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { L1, DemoSentence } from "@/lib/demoData";
import type { Mismatch } from "@/lib/pronunciation";
import type { NoTones, ToneReport } from "@/lib/toneScore";
import type { Theme } from "@/lib/theme";

export type Stage =
  | "idle"
  | "recording"
  | "analyzing"
  | "diagnosis"
  | "no_speech"
  | "golden"
  | "mirror"
  | "resolved"
  | "error";

export type AsrProvider = "browser" | "openai" | "huggingface" | "none";

export interface ReferenceClip {
  blob: Blob;
  url: string;
  durationSec: number;
}

export interface VoiceClone {
  /** ElevenLabs voice id once cloning has completed. */
  voiceId: string;
  /** Signed by /api/clone; absent for the stock demo voice. */
  voiceToken?: string;
  /** Whether we generated from the live recording or fell back to the canned voice. */
  source: "live" | "fallback";
}

export interface GoldenClip {
  url: string;
  source: "elevenlabs" | "prerendered";
}

export type TutorLanguage = "uz" | "ru" | "en";

const browserLanguage = (): TutorLanguage => {
  const code = typeof navigator === "undefined" ? "" : navigator.language.slice(0, 2);
  return code === "uz" || code === "ru" ? code : "en";
};
/** Only Uzbek and Russian say anything about the learner's first language. */
const firstLanguage: Partial<Record<TutorLanguage, L1>> = { uz: "uzbek", ru: "russian" };

export interface TutorExplanation {
  explanation: string;
  tip: string;
  /** Which engine produced this content:
   *  - "openai"   — primary (GPT-4o-mini, set in /api/explain.py)
   *  - "gemini"   — automatic backup when OpenAI is unreachable
   *  - "guide" — the written tone cues, used for every tone mismatch
   *  - "fallback" — the offline phoneme × L1 × language library
   *    (used when both live providers fail or while a live call
   *    is in flight) */
  source: "openai" | "gemini" | "fallback" | "guide";
  language: TutorLanguage;
}

interface SessionState {
  /* ----- Demo configuration ----- */
  l1: L1;
  sentenceId: string;
  setL1: (l1: L1) => void;
  setSentenceId: (id: string) => void;

  /** User-supplied sentence created via /api/translate. When set,
   *  takes priority over `sentenceId` everywhere — App.tsx reads
   *  `getActiveSentence()` rather than calling `getDemoSentence`
   *  directly. Selecting one of the built-in sentences clears
   *  this back to null. */
  customSentence: DemoSentence | null;
  setCustomSentence: (s: DemoSentence | null) => void;

  /* ----- State machine ----- */
  stage: Stage;
  error: string | null;
  goto: (s: Stage) => void;
  fail: (msg: string) => void;
  reset: () => void;

  /* ----- Reference + clone (cached per session) ----- */
  reference: ReferenceClip | null;
  setReference: (r: ReferenceClip | null) => void;

  /** Whether voices can be copied at present; false until the server says so. */
  canClone: boolean;
  setCanClone: (v: boolean) => void;

  clone: VoiceClone | null;
  setClone: (c: VoiceClone | null) => void;

  /** True while /api/clone is in flight. Drives the ReferenceStage
   *  progress indicator so the user sees the 10-20s ElevenLabs IVC
   *  wait isn't a frozen screen. */
  cloning: boolean;
  setCloning: (v: boolean) => void;

  /* ----- Per-attempt artifacts ----- */
  targetRecording: { url: string; blob: Blob } | null;
  setTargetRecording: (r: { url: string; blob: Blob } | null) => void;

  /** First syllable where the attempt left the target sentence.
   *  Null when the recogniser heard the whole sentence correctly. */
  mismatch: Mismatch | null;
  setMismatch: (m: Mismatch | null) => void;

  /** Tone by tone, from the sound. Null until the model voice has arrived. */
  tones: ToneReport | NoTones | null;
  setTones: (t: ToneReport | NoTones | null) => void;

  /** What the ASR (browser OR Whisper) actually heard. Empty if no-speech. */
  lastTranscript: string;
  setLastTranscript: (t: string) => void;

  /** Which engine produced the transcript — surfaced in the UI for honesty. */
  asrProvider: AsrProvider;
  setAsrProvider: (p: AsrProvider) => void;

  /** Reason string from the failing ASR call — shown in NoSpeechStage for debug. */
  asrReason: string | null;
  setAsrReason: (r: string | null) => void;

  /** Confidence 0..1 as reported by the browser engine; null when the
   *  engine gave none. Never filled in with a made-up default. */
  asrConfidence: number | null;
  setAsrConfidence: (v: number | null) => void;

  golden: GoldenClip | null;
  setGolden: (g: GoldenClip | null) => void;

  /** Set when produceGoldenVoice() decided NOT to provide a clip
   *  (synth failure, missing clone, etc). Drives the explicit
   *  "Audio unavailable" UI on GoldenStage — production policy is
   *  to refuse to play a substitute speaker. Null means we're
   *  still waiting on the live synthesis to complete. */
  goldenError: string | null;
  setGoldenError: (e: string | null) => void;

  /* ----- Languages ----- */
  uiLanguage: TutorLanguage;
  /** The tutor follows; its own switch can still differ afterwards. */
  setUiLanguage: (l: TutorLanguage) => void;

  /* ----- Light or night ----- */
  theme: Theme;
  setTheme: (theme: Theme) => void;

  /* ----- Native-language tutor ----- */
  tutorLanguage: TutorLanguage;
  setTutorLanguage: (l: TutorLanguage) => void;

  tutor: TutorExplanation | null;
  tutorLoading: boolean;
  setTutor: (t: TutorExplanation | null) => void;
  setTutorLoading: (loading: boolean) => void;

  /* ----- Step completion metrics (driven into RESOLVED report) ----- */
  /** Recording duration in seconds — captured after the user stops. */
  recordingDurationSec: number | null;
  setRecordingDurationSec: (v: number | null) => void;
  /** Share of target syllables the recogniser heard as intended. */
  charCoveragePct: number | null;
  setCharCoveragePct: (v: number | null) => void;
  /** How much of the Golden Voice clip the user actually heard, 0-100. */
  goldenListenedPct: number | null;
  setGoldenListenedPct: (v: number | null) => void;
  /** Highest match score reached during the Mirror stage, 0-100. */
  peakMirrorAlignmentPct: number | null;
  setPeakMirrorAlignmentPct: (v: number | null) => void;

  /* ----- Stats for "attempts" display ----- */
  attemptsThisSession: number;
  bumpAttempts: () => void;
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
  l1: firstLanguage[browserLanguage()] ?? "russian",
  sentenceId: "wo_xi_huan_xue_zhong_wen",
  // Setting a built-in sentence clears any active custom one — the
  // two are mutually exclusive sources of truth for "what is the
  // current sentence".
  setL1: (l1) => set({ l1 }),
  setSentenceId: (sentenceId) => set({ sentenceId, customSentence: null }),

  customSentence: null,
  setCustomSentence: (customSentence) => set({ customSentence }),

  stage: "idle",
  error: null,
  goto: (stage) => set({ stage, error: null }),
  fail: (error) => set({ stage: "error", error }),
  reset: () =>
    set({
      stage: "idle",
      error: null,
      targetRecording: null,
      mismatch: null,
      tones: null,
      lastTranscript: "",
      asrProvider: "none",
      asrReason: null,
      asrConfidence: null,
      golden: null,
      goldenError: null,
      tutor: null,
      tutorLoading: false,
      recordingDurationSec: null,
      charCoveragePct: null,
      goldenListenedPct: null,
      peakMirrorAlignmentPct: null,
    }),

  reference: null,
  setReference: (reference) => set({ reference }),

  canClone: false,
  setCanClone: (canClone) => set({ canClone }),

  clone: null,
  setClone: (clone) => set({ clone }),

  cloning: false,
  setCloning: (cloning) => set({ cloning }),

  targetRecording: null,
  setTargetRecording: (targetRecording) => set({ targetRecording }),

  mismatch: null,
  setMismatch: (mismatch) => set({ mismatch }),

  tones: null,
  setTones: (tones) => set({ tones }),

  lastTranscript: "",
  setLastTranscript: (lastTranscript) => set({ lastTranscript }),

  asrProvider: "none",
  setAsrProvider: (asrProvider) => set({ asrProvider }),

  asrReason: null,
  setAsrReason: (asrReason) => set({ asrReason }),

  asrConfidence: null,
  setAsrConfidence: (asrConfidence) => set({ asrConfidence }),

  golden: null,
  // Clear the error whenever a valid golden clip lands — keeps the
  // two fields from getting out of sync. Manual reset still works
  // via setGoldenError(null).
  setGolden: (golden) =>
    set(golden ? { golden, goldenError: null } : { golden }),

  goldenError: null,
  setGoldenError: (goldenError) => set({ goldenError }),

  uiLanguage: browserLanguage(),
  setUiLanguage: (uiLanguage) =>
    set((s) => ({ uiLanguage, tutorLanguage: uiLanguage, l1: firstLanguage[uiLanguage] ?? s.l1 })),

  theme: "light",
  setTheme: (theme) => set({ theme }),

  tutorLanguage: browserLanguage(),
  setTutorLanguage: (tutorLanguage) => set({ tutorLanguage }),

  tutor: null,
  tutorLoading: false,
  setTutor: (tutor) => set({ tutor, tutorLoading: false }),
  setTutorLoading: (tutorLoading) => set({ tutorLoading }),

  recordingDurationSec: null,
  setRecordingDurationSec: (recordingDurationSec) => set({ recordingDurationSec }),
  charCoveragePct: null,
  setCharCoveragePct: (charCoveragePct) => set({ charCoveragePct }),
  goldenListenedPct: null,
  setGoldenListenedPct: (goldenListenedPct) => set({ goldenListenedPct }),
  peakMirrorAlignmentPct: null,
  setPeakMirrorAlignmentPct: (peakMirrorAlignmentPct) => set({ peakMirrorAlignmentPct }),

  attemptsThisSession: 0,
  bumpAttempts: () => set((s) => ({ attemptsThisSession: s.attemptsThisSession + 1 })),
    }),
    {
      name: "mirror-session",
      storage: createJSONStorage(() => localStorage),
      // Persist ONLY user preferences — language pair, last sentence,
      // tutor language. The voice clone is deliberately NOT persisted:
      // it is deleted when the page closes.
      // Blob URLs, per-attempt scores and Gemini explanations are
      // also intentionally excluded — they'd lie or 404 after reload.
      partialize: (state) => ({
        l1: state.l1,
        sentenceId: state.sentenceId,
        tutorLanguage: state.tutorLanguage,
        uiLanguage: state.uiLanguage,
        theme: state.theme,
      }),
      version: 2,
    }
  )
);
