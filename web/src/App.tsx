import { useCallback, useEffect, useRef, useState } from "react";
import { Welcome } from "@/components/Welcome";
import { Header, PlainHeader } from "@/components/Header";
import { StageView } from "@/components/StageView";
import { IdleStage } from "@/components/stages/IdleStage";
import { RecordingStage } from "@/components/stages/RecordingStage";
import { AnalyzingStage } from "@/components/stages/AnalyzingStage";
import { DiagnosisStage } from "@/components/stages/DiagnosisStage";
import { NoSpeechStage } from "@/components/stages/NoSpeechStage";
import { GoldenStage } from "@/components/stages/GoldenStage";
import { ChangeStage } from "@/components/stages/ChangeStage";
import { ProfileStage } from "@/components/stages/ProfileStage";
import { MirrorStage } from "@/components/stages/MirrorStage";
import { ResolvedStage } from "@/components/stages/ResolvedStage";
import { ReferenceStage } from "@/components/stages/ReferenceStage";
import { useRecorder } from "@/hooks/useRecorder";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useSession, type AsrProvider, type TutorLanguage } from "@/store/session";
import { api } from "@/lib/api";
import { outcomeOf } from "@/lib/outcome";
import { comparePronunciation, mismatchPhoneme, toneName } from "@/lib/pronunciation";
import { activeSentence } from "@/lib/activeSentence";
import { measureTones, warmEar } from "@/lib/ear";
import { keepClips } from "@/lib/clips";
import { returning, startAccount, useAccount } from "@/lib/account";
import { useProgress } from "@/lib/progress";
import { useT } from "@/i18n";
import { DEMO_USER } from "@/data/demoUser";
import { cn, sleep } from "@/lib/utils";
import { getInstantTutor, isTone } from "@/lib/tutorFallback";
import {
  isSpeechRecognitionSupported,
  startRecognition,
  type RecognitionSession,
} from "@/lib/speechRecognition";
import type { Recording } from "@/lib/audio";

/**
 * Mirror — single-page state machine.
 *
 * The 4-step demo loop lives entirely here. We delegate visuals to per-stage
 * components and own only orchestration: when each stage hands off to the
 * next, how API calls degrade to fallbacks, and how the recorder hook is
 * shared between the reference capture sub-flow and the main loop.
 */

const MAIN_MAX_SECONDS = 8;
const REF_MAX_SECONDS = 10;

type Mode = "main" | "reference" | "change" | "profile";

interface ModelClip {
  url: string;
  source: "elevenlabs" | "prerendered";
}

/** The model voice, once per sentence and voice: a retry costs nothing. */
const clips = new Map<string, Promise<ModelClip>>();
function modelClip(voiceId: string, hanzi: string, token?: string): Promise<ModelClip> {
  const key = `${voiceId}|${hanzi}`;
  let clip = clips.get(key);
  if (!clip) {
    // Characters, not pinyin: given pinyin, the voice reads the letters and
    // speech recognition does not recognise the result as Mandarin.
    clip = api.synthesize(voiceId, hanzi, token).then((res) => {
      if (!res.audioBase64) throw new Error("no_audio");
      return { url: base64ToBlobUrl(res.audioBase64, "audio/mpeg"), source: res.source };
    });
    clips.set(key, clip);
    clip.catch(() => clips.delete(key));
  }
  return clip;
}

/** Mirror opens to those who have signed in; others see what it is and the way in. */
export default function App() {
  useEffect(startAccount, []);
  const language = useSession((s) => s.uiLanguage);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const { signedIn, checking } = useAccount();
  // An earlier sign-in is trusted while it is being picked up, so nothing flickers.
  if (signedIn || (checking && !returning)) return <Practice />;
  return checking ? <PlainHeader /> : <Welcome />;
}

function Practice() {
  const session = useSession();
  const t = useT();
  const [mode, setMode] = useState<Mode>("main");
  const { setCanClone } = session;
  useEffect(() => {
    api.canClone().then(setCanClone, () => undefined);
  }, [setCanClone]);

  /* ----------- Main loop transitions ----------- */

  // Speech recognition runs in parallel with the audio recorder. We start
  // it on mic press and stop it when recording stops. The ASR result
  // drives the analysis (real signal, per DEV_HANDOVER §5).
  const recognitionRef = useRef<RecognitionSession | null>(null);

  // Bumped whenever an attempt starts or is abandoned. Async work captures
  // the value first and drops its result if the attempt has moved on.
  const attemptRef = useRef(0);
  const tutorRequestRef = useRef(0);

  const handleMainFinish = useCallback(
    async (result: Recording) => {
      recognitionRef.current?.stop();
      session.setTargetRecording({ url: result.url, blob: result.blob });
      session.setRecordingDurationSec(result.duration);
      session.goto("analyzing");
      await runAnalysisAndDiagnosis(result);
    },
    // runAnalysisAndDiagnosis is defined below and never changes; store
    // setters are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const mainRec = useRecorder(MAIN_MAX_SECONDS, handleMainFinish);

  // Shared post-recording flow for the reference capture. Wired to BOTH
  // the manual "Stop & clone" button AND useRecorder's auto-stop
  // callback — otherwise the 10s ceiling left the user frozen on the
  // ReferenceStage with no clone request in flight.
  // The processing ref guards against the (rare) race where manual
  // stop and the timer's auto-finalize fire for the same Recording —
  // without it we'd burn two ElevenLabs voice slots per capture.
  const refProcessingRef = useRef(false);
  const askModelRef = useRef(() => {});
  const processReferenceRecording = useCallback(
    async (result: Recording) => {
      if (refProcessingRef.current) return;
      refProcessingRef.current = true;
      session.setReference({
        blob: result.blob,
        url: result.url,
        durationSec: result.duration,
      });

      // If the user is re-capturing (an old live clone already exists),
      // release that slot before we burn a new one — Starter plan caps
      // the workspace at 10 IVC voices. Best-effort; failures are silent.
      const previousClone = session.clone;
      if (
        previousClone &&
        previousClone.source === "live" &&
        previousClone.voiceId !== "demo-fallback"
      ) {
        void api.deleteVoice(previousClone.voiceId, previousClone.voiceToken);
      }

      // Stay on the ReferenceStage with a visible progress indicator
      // while ElevenLabs IVC runs (8-20s). Without this the screen
      // freezes silently and users assume the app hung.
      session.setCloning(true);
      try {
        const cloneRes = await api.cloneVoice(result.blob, `mirror-${session.l1}`);
        session.setClone({
          voiceId: cloneRes.voiceId,
          voiceToken: cloneRes.voiceToken,
          source: cloneRes.source === "elevenlabs" ? "live" : "fallback",
        });
        // Recorded from the model voice screen: say the sentence once more, now
        // in the learner's voice.
        if (cloneRes.source === "elevenlabs" && useSession.getState().stage === "golden") askModelRef.current();
      } catch {
        session.setClone({ voiceId: "demo-fallback", source: "fallback" });
      } finally {
        session.setCloning(false);
        refProcessingRef.current = false;
      }
      setMode("main");
    },
    [session]
  );

  const refRec = useRecorder(REF_MAX_SECONDS, processReferenceRecording);

  const startingRef = useRef(false);
  const releasedEarlyRef = useRef(false);

  // Every path back to IDLE goes through here so nothing from the old
  // attempt — mic, recogniser, in-flight calls — survives the reset.
  const resetAttempt = useCallback(() => {
    attemptRef.current++;
    tutorRequestRef.current++;
    releasedEarlyRef.current = true;
    mainRec.cancel();
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    session.reset();
    // mainRec.cancel and the store setters are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onStartRecording = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    releasedEarlyRef.current = false;
    const ok = await mainRec.start();
    startingRef.current = false;
    if (!ok) return;
    if (releasedEarlyRef.current) {
      mainRec.cancel();
      return;
    }
    attemptRef.current++;
    warmEar();
    // Kick off parallel ASR. If unsupported, the session resolves with
    // an empty transcript and we treat it as "no-speech" honestly.
    if (isSpeechRecognitionSupported()) {
      recognitionRef.current = startRecognition("zh-CN", MAIN_MAX_SECONDS + 1);
    } else {
      recognitionRef.current = null;
    }
    session.goto("recording");
  }, [mainRec, session]);

  const onStopRecording = useCallback(async () => {
    if (startingRef.current) {
      releasedEarlyRef.current = true;
      return;
    }
    const result = await mainRec.stop();
    if (result) await handleMainFinish(result);
  }, [mainRec, handleMainFinish]);

  const requestTutorExplanation = useCallback(
    async (phoneme: string, transcript: string, language: TutorLanguage) => {
      // Read live state: this callback outlives sentence and L1 changes.
      const session = useSession.getState();
      const sentence = activeSentence(session);
      const request = ++tutorRequestRef.current;
      const stale = () => tutorRequestRef.current !== request;
      // The panel renders a spinner while OpenAI is in flight
      // (typical 2-5s) — the library is no longer painted up front.
      // With Gemini's 8-15s latency we needed the instant canned
      // content to avoid an empty panel; OpenAI is fast enough that
      // the brief wait is preferable to painting one explanation
      // and then swapping it to a different one a few seconds later.
      // The library now fires only as a true emergency fallback if
      // BOTH live providers fail.
      if (isTone(phoneme)) {
        session.setTutor(getInstantTutor(phoneme, language));
        return;
      }
      session.setTutor(null);
      session.setTutorLoading(true);
      try {
        const res = await api.explain({
          transcript,
          target: sentence.hanzi,
          pinyin: sentence.pinyin,
          l1: session.l1,
          phoneme,
          language,
          expected: session.mismatch?.expected.pinyin,
          heard: session.mismatch?.heard?.pinyin,
        });
        if (stale()) return;
        if (res.source === "openai" || res.source === "gemini") {
          session.setTutor({
            explanation: res.explanation,
            tip: res.tip,
            source: res.source,
            language,
          });
        } else {
          // Both live providers fell through (timeout, quota, bad
          // JSON). Paint the offline phoneme × L1 × language library
          // entry so the panel never stays empty — labelled
          // "Offline fallback" via source: "fallback".
          session.setTutor(getInstantTutor(phoneme, language));
        }
      } catch {
        if (stale()) return;
        // Network failure or AbortController timeout. Same emergency
        // path as a fallback-source response — paint the library.
        session.setTutor(getInstantTutor(phoneme, language));
      }
    },
    []
  );

  // The panel's own switch and the interface language both end up here.
  useEffect(() => {
    const { stage, tutor, tutorLoading, lastTranscript } = useSession.getState();
    const phoneme = tutorSubject();
    if (stage !== "diagnosis" || !phoneme || (!tutor && !tutorLoading)) return;
    void requestTutorExplanation(phoneme, lastTranscript, session.tutorLanguage);
  }, [session.tutorLanguage, requestTutorExplanation]);

  const runAnalysisAndDiagnosis = useCallback(
    async (target: Recording) => {
      // Read live state: a memoised closure here used to miss custom
      // sentences and diff the attempt against the built-in one.
      const session = useSession.getState();
      const attempt = attemptRef.current;
      const abandoned = () => attemptRef.current !== attempt;
      const sentence = activeSentence(session);

      // ----------- C.3 dual-provider ASR -----------
      // 1. Browser Web Speech API is primary (sub-second, started in
      //    parallel by onStartRecording).
      // 2. Server speech recognition is the fallback when the
      //    browser engine is unavailable or returns nothing useful.
      // We never lie when both produce empty: route to NO SPEECH.
      const recognition = recognitionRef.current;
      const browserAsr = recognition
        ? await recognition.result
        : { transcript: "", confidence: 0, supported: false as const };
      if (abandoned()) return;
      recognitionRef.current = null;

      let transcript = browserAsr.transcript;
      let provider: AsrProvider = "none";
      let reason: string | null = null;

      const browserUsable = browserAsr.supported && transcript.length > 0;

      if (browserUsable) {
        provider = "browser";
      } else {
        // Whisper is now the fallback for ANY empty browser result,
        // including `error: "no-speech"`. The previous gate skipped
        // Whisper on no-speech, on the theory that the browser had
        // listened and confirmed silence. Mobile reality: Chrome
        // Android, Samsung Internet, and in-app webviews routinely
        // return "no-speech" while a perfectly valid sentence sits in
        // the audio blob — language-pack gaps, audio-focus loss to
        // the SR engine, and in-app webview restrictions all surface
        // as the same error. Whisper gets the real audio bytes and
        // produces a transcript anyway. Cost is one HF call per
        // false negative — worth it for the user actually being
        // heard.
        const browserFailReason = !browserAsr.supported
          ? "browser · unsupported"
          : `browser · ${browserAsr.error ?? "empty"}`;
        try {
          const hf = await api.asr(target.blob);
          if (hf.transcript) {
            transcript = hf.transcript;
            provider = hf.source === "openai" ? "openai" : "huggingface";
            reason = hf.source;
          } else {
            // HF also returned empty — combine both reasons so the
            // debug surface shows the full path that was tried.
            reason = `${browserFailReason} · server · ${hf.source}${hf.reason ? ` · ${hf.reason}` : ""}`;
          }
        } catch (err) {
          reason = `${browserFailReason} · server · network · ${err instanceof Error ? err.message : "unknown"}`;
        }
      }

      if (abandoned()) return;

      // Earlier builds had a §10 "demo cannot fail" fallback that
      // loaded a pre-computed analysis JSON when both ASR paths came
      // back empty — silence would still produce a coherent
      // DiagnosisCard built from a mock transcript the user never
      // spoke. The production cutover removed it: silence now
      // routes to NoSpeechStage with the real upstream reason. We
      // never invent a diagnosis for audio that didn't exist.

      session.setLastTranscript(transcript);
      session.setAsrProvider(provider);
      session.setAsrReason(reason);
      session.setAsrConfidence(
        provider === "browser" && browserAsr.confidence > 0 ? browserAsr.confidence : null
      );

      const noSpeech = transcript.length === 0;
      const { mismatch, matchPct, present } = comparePronunciation(sentence.hanzi, transcript);
      session.setCharCoveragePct(matchPct);
      session.setMismatch(noSpeech ? null : mismatch);

      // Starts before the pause below so the panel is often ready in time.
      // A tone waits for the measurement.
      const phoneme = mismatch && mismatch.kind !== "tone" && !noSpeech ? mismatchPhoneme(mismatch) : null;
      if (phoneme) void requestTutorExplanation(phoneme, transcript, session.tutorLanguage);

      // The model voice is needed on the next screen anyway; asking for it now
      // also lets the tones be measured against it.
      if (!noSpeech) void prepareModel(target.url, matchPct, present);

      // Long enough to see which syllable was flagged.
      await sleep(700);
      if (abandoned()) return;
      session.bumpAttempts();

      if (noSpeech) {
        session.goto("no_speech");
        return;
      }
      session.goto("diagnosis");
    },
    [requestTutorExplanation]
  );

  /** Measures the attempt and fetches the model voice at the same time. */
  const prepareModel = useCallback(
    async (attemptUrl: string, matchPct: number, present: boolean[]) => {
      const session = useSession.getState();
      const attempt = attemptRef.current;
      const { hanzi } = activeSentence(session);
      const voiceId = session.clone?.voiceId ?? DEMO_USER.voiceId;
      let error = "no_voice_id";
      const fetched =
        voiceId && voiceId !== "demo-fallback"
          ? modelClip(voiceId, hanzi, session.clone?.voiceToken).catch((err: unknown) => {
              error = err instanceof Error ? err.message : "synth_failed";
              return null;
            })
          : null;

      // The tones need no model voice, so the result does not wait for one.
      let report = session.tones;
      if (!report || typeof report === "string") {
        // Half a different sentence has no syllables to line up.
        report = matchPct < 50 ? "mismatch" : await measureTones(hanzi, attemptUrl, null, present).catch(() => "offline" as const);
        if (attemptRef.current !== attempt) return;
        session.setTones(report);
        const { mismatch, tutorLanguage } = useSession.getState();
        if (typeof report !== "string") {
          useProgress.getState().record(hanzi, report.results, mismatch && mismatch.kind !== "tone" ? mismatch.index : undefined);
          void keepClips(report.results, attemptUrl).catch(() => undefined);
        }
        const outcome = outcomeOf(mismatch, report);
        // Advice on another sound is already on its way.
        if (outcome.kind === "off" && (!outcome.mismatch || outcome.mismatch.kind === "tone")) {
          void requestTutorExplanation(tutorSubject()!, "", tutorLanguage);
        }
      }

      const clip: ModelClip | null = await fetched;
      if (attemptRef.current !== attempt) return;
      session.setGolden(clip && { url: clip.url, source: clip.source });
      // GoldenStage says so; a different speaker's voice is never substituted.
      if (!clip) session.setGoldenError(error);
      if (!clip || typeof report === "string") return;
      // Once more with the model voice, to lay one line over the other.
      const both = await measureTones(hanzi, attemptUrl, clip.url, present).catch(() => null);
      if (attemptRef.current === attempt && both && typeof both !== "string") session.setTones(both);
    },
    [requestTutorExplanation]
  );

  /** Asks for the model voice again, for the same attempt. */
  const askModel = useCallback(() => {
    const { targetRecording, charCoveragePct, lastTranscript } = useSession.getState();
    if (!targetRecording) return;
    session.setGolden(null);
    session.setGoldenError(null);
    const { hanzi } = activeSentence(useSession.getState());
    void prepareModel(targetRecording.url, charCoveragePct ?? 0, comparePronunciation(hanzi, lastTranscript).present);
  }, [session, prepareModel]);
  askModelRef.current = askModel;

  const onDiagnosisContinue = useCallback(() => {
    session.goto("golden");
    // It failed while the diagnosis was on screen; ask once more.
    if (useSession.getState().goldenError) askModel();
  }, [session, askModel]);

  const onGoldenContinue = useCallback(() => session.goto("mirror"), [session]);

  // Opened from the first screen there is no attempt to report on.
  const onMirrorDone = useCallback(
    () => (session.targetRecording ? session.goto("resolved") : resetAttempt()),
    [session, resetAttempt]
  );

  /* ----------- Reference capture sub-flow ----------- */

  const onStartReference = useCallback(() => setMode("reference"), []);
  const onExitReference = useCallback(() => {
    refRec.cancel();
    setMode("main");
    // refRec.cancel is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "Use demo voice (faster)" escape hatch — wires the bundled preset
  // voice into the session so the user can keep going without the 10s
  // capture step. Golden Voice will speak in DEMO_USER's timbre, and
  // the IdleStage ReferenceCard makes that explicit so the user isn't
  // misled into thinking the playback is their own.
  const onSkipWithDemoVoice = useCallback(() => {
    if (DEMO_USER.voiceId) {
      session.setClone({ voiceId: DEMO_USER.voiceId, source: "fallback" });
    } else {
      session.setClone({ voiceId: "demo-fallback", source: "fallback" });
    }
    setMode("main");
  }, [session]);

  const onBeginReferenceCapture = useCallback(async () => {
    const ok = await refRec.start();
    if (!ok) {
      // Stay on the reference screen; the hook surfaces its own error.
      return;
    }
  }, [refRec]);

  // Manual Stop button: finalize and route through the same
  // processReferenceRecording flow as the timer's auto-stop. The
  // processing guard inside that function dedupes the (rare) case
  // where the button click and the 10s tick fire near-simultaneously.
  const onStopReferenceCapture = useCallback(async () => {
    const result = await refRec.stop();
    if (result) await processReferenceRecording(result);
  }, [refRec, processReferenceRecording]);

  /* ----- Voice-slot cleanup on tab close (ElevenLabs Starter cap) -----
   *
   * sendBeacon survives the unload event; a regular fetch in beforeunload
   * is typically cancelled by the browser. We only fire it for live
   * clones — preset and demo-fallback IDs are protected server-side. */
  useEffect(() => {
    const handler = () => {
      const c = session.clone;
      if (!c || c.source !== "live" || c.voiceId === "demo-fallback") return;
      if (DEMO_USER.voiceId && c.voiceId === DEMO_USER.voiceId) return;
      try {
        const blob = new Blob([JSON.stringify({ voiceId: c.voiceId, voiceToken: c.voiceToken })], {
          type: "application/json",
        });
        navigator.sendBeacon("/api/clone_delete", blob);
      } catch {
        /* best-effort cleanup; ignore */
      }
    };
    window.addEventListener("pagehide", handler);
    window.addEventListener("beforeunload", handler);
    return () => {
      window.removeEventListener("pagehide", handler);
      window.removeEventListener("beforeunload", handler);
    };
  }, [session.clone]);

  /* ----------- Keyboard shortcuts (v02 §4 / §6.2 / §6.3) ----------- */
  // Map the current stage to the right action set so Space / Enter / Esc
  // drive the entire loop without touching the mouse.
  const stageAdvance =
    session.stage === "diagnosis"
      ? onDiagnosisContinue
      : session.stage === "golden"
        ? onGoldenContinue
        : session.stage === "mirror"
          ? onMirrorDone
          : session.stage === "resolved"
            ? resetAttempt
            : session.stage === "no_speech"
              ? resetAttempt
              : undefined;

  // Cmd/Ctrl+Shift+D — emergency reset. Wipes per-attempt state and
  // drops the user back to IDLE. The earlier killswitch silently
  // swapped in a demo voice so the on-stage flow could keep playing;
  // production policy is honest, so we just reset cleanly and let
  // the user re-capture if they want to continue.
  const onKillswitch = useCallback(() => {
    const prev = session.clone;
    if (prev && prev.source === "live" && prev.voiceId !== "demo-fallback") {
      if (!DEMO_USER.voiceId || prev.voiceId !== DEMO_USER.voiceId) {
        void api.deleteVoice(prev.voiceId, prev.voiceToken);
      }
    }
    resetAttempt();
    session.setClone(null);
    setMode("main");
  }, [session, resetAttempt]);

  // The earlier Cmd+G "force Golden Voice fallback" shortcut was
  // removed with the rest of the demo-voice swap path — there is no
  // longer a pre-rendered MP3 we could swap to.

  useKeyboardShortcuts({
    enabled: mode === "main",
    spaceMode:
      session.stage === "idle"
        ? "start"
        : session.stage === "recording"
          ? "stop"
          : null,
    onStartRecord: onStartRecording,
    onStopRecord: onStopRecording,
    onAdvance: stageAdvance,
    onReset: resetAttempt,
    onKillswitch,
  });

  /* ----------- Cleanup on unmount ----------- */
  useEffect(() => {
    return () => {
      if (session.reference?.url) URL.revokeObjectURL(session.reference.url);
      if (session.targetRecording?.url) URL.revokeObjectURL(session.targetRecording.url);
      if (session.golden?.url && session.golden.url.startsWith("blob:")) {
        URL.revokeObjectURL(session.golden.url);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ----------- Render ----------- */
  // The menu is there between exercises, not during one.
  const place =
    mode === "change" || mode === "profile"
      ? mode
      : mode === "reference"
        ? null
        : session.stage === "idle"
          ? "practice"
          : session.stage === "mirror" && !session.targetRecording
            ? "mirror"
            : null;
  return (
    <div className="min-h-dvh flex flex-col bg-bg text-fg">
      <Header
        at={place}
        onGo={(to) => {
          resetAttempt();
          setMode(to === "change" || to === "profile" ? to : "main");
          if (to === "mirror") session.goto("mirror");
          window.scrollTo(0, 0);
        }}
      />
      <main className={cn("flex-1 relative", place && "max-sm:pb-14")}>
        {mode === "reference" ? (
          <StageView stageKey="reference" variant="slide">
            <ReferenceStage
              micError={refRec.error}
              recording={refRec.state === "recording"}
              liveSamples={refRec.liveSamples}
              elapsed={refRec.elapsed}
              maxSeconds={REF_MAX_SECONDS}
              onStart={onBeginReferenceCapture}
              onStop={onStopReferenceCapture}
              onBack={onExitReference}
              onSkipWithDemoVoice={onSkipWithDemoVoice}
              hasExistingClone={!!session.clone}
            />
          </StageView>
        ) : mode === "change" ? (
          <StageView stageKey="change" variant="fade">
            <ChangeStage onPractise={() => setMode("main")} />
          </StageView>
        ) : mode === "profile" ? (
          <StageView stageKey="profile" variant="fade">
            <ProfileStage />
          </StageView>
        ) : session.stage === "idle" ? (
          <StageView stageKey="idle" variant="slide">
            <IdleStage
              onStartRecording={onStartRecording}
              onStartReference={onStartReference}
              onOpenCamera={() => session.goto("mirror")}
              micError={mainRec.error}
            />
          </StageView>
        ) : session.stage === "recording" ? (
          <StageView stageKey="recording" variant="scan">
            <RecordingStage
              liveVoice={mainRec.liveVoice}
              elapsed={mainRec.elapsed}
              maxSeconds={MAIN_MAX_SECONDS}
              onStop={onStopRecording}
            />
          </StageView>
        ) : session.stage === "analyzing" ? (
          <StageView stageKey="analyzing" variant="fade">
            <AnalyzingStage />
          </StageView>
        ) : session.stage === "diagnosis" ? (
          <StageView stageKey="diagnosis" variant="slam">
            <DiagnosisStage onContinue={onDiagnosisContinue} />
          </StageView>
        ) : session.stage === "no_speech" ? (
          <StageView stageKey="no_speech" variant="slide">
            <NoSpeechStage onRetry={resetAttempt} />
          </StageView>
        ) : session.stage === "golden" ? (
          <StageView stageKey="golden" variant="scan">
            <GoldenStage onContinue={onGoldenContinue} onRetry={resetAttempt} onOwnVoice={onStartReference} />
          </StageView>
        ) : session.stage === "mirror" ? (
          <StageView stageKey="mirror" variant="fade">
            <MirrorStage onDone={onMirrorDone} onSkip={onMirrorDone} standalone={!session.targetRecording} />
          </StageView>
        ) : session.stage === "resolved" ? (
          <StageView stageKey="resolved" variant="slide">
            <ResolvedStage onAgain={resetAttempt} onNext={resetAttempt} />
          </StageView>
        ) : (
          <StageView stageKey="error" variant="fade">
            <ErrorView message={session.error ?? ""} onReset={resetAttempt} />
          </StageView>
        )}
        {(place === "practice" || place === "profile") && (
          <footer className="container py-6 text-sm">
            <a href="/privacy" className="text-fg/60 hover:text-fg underline underline-offset-4 decoration-line">
              {t.privacy.title}
            </a>
          </footer>
        )}
      </main>
    </div>
  );
}

/** What the tutor should talk about: the syllable that was misheard, or else
 *  the first tone that measured wrong. */
function tutorSubject(): string | null {
  const { mismatch, tones } = useSession.getState();
  const outcome = outcomeOf(mismatch, tones);
  if (outcome.mismatch) return mismatchPhoneme(outcome.mismatch);
  return outcome.kind === "off" ? toneName(outcome.tones[0].syllable) : null;
}

function ErrorView({ message, onReset }: { message: string; onReset: () => void }) {
  const t = useT();
  return (
    <div className="container py-20 text-center">
      <div className="font-stamp text-3xl text-signal mb-4">{t.common.fault}</div>
      <p className="text-fg/60 font-data text-sm mb-6">{message}</p>
      <button onClick={onReset} className="font-stamp text-sm uppercase tracking-tighter border border-line px-5 h-10">
        {t.common.reset}
      </button>
    </div>
  );
}

function base64ToBlobUrl(base64: string, mime: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}
