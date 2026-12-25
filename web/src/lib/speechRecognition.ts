/**
 * Browser-native ASR using the Web Speech API.
 *
 * Why we use this over a HuggingFace wav2vec2 endpoint:
 *   - The phoneme-level MDD models we'd ideally want
 *     (mrrubino/..., facebook/wav2vec2-xlsr-53-espeak-cv-ft) are not
 *     deployed to the HF Inference API. Calling /api/mdd would
 *     always fall back to a hardcoded trigger phoneme, so the real
 *     signal would be missing — the same /y/ would fire even when
 *     the user said nothing.
 *   - `SpeechRecognition` is free, zero-token, runs in Chrome / Edge
 *     / Safari, and returns Mandarin characters when zh-CN is
 *     selected. From the actual transcript we compare against the
 *     expected sentence character by character and pin the first
 *     true mismatch.
 *
 * Browser support note: Firefox does not implement SpeechRecognition.
 * `isSupported()` returns false there and callers fall back to the
 * L1-default trigger phoneme.
 */

// The Web Speech API type definitions are not in every TS lib version;
// declare the bits we use rather than depending on lib.dom edge cases.
interface SpeechResultAlternative {
  transcript: string;
  confidence: number;
}
interface SpeechResult {
  isFinal: boolean;
  0: SpeechResultAlternative;
  length: number;
}
interface SpeechRecognitionEvent extends Event {
  results: { [index: number]: SpeechResult; length: number };
}
interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message: string;
}
interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechRecognitionEvent) => void) | null;
  onerror: ((e: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  // Debug toggle: visiting "/?asr=hf" forces the HuggingFace Whisper
  // fallback path so we can validate the server-side ASR even on
  // Chrome where the browser engine would otherwise win the race.
  if (typeof window !== "undefined") {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("asr") === "hf") return false;
    } catch {
      // ignore — fall through to native detection
    }
  }
  return getCtor() !== null;
}

export interface RecognitionResult {
  transcript: string;
  confidence: number;
  supported: boolean;
  error?: string;
}

/**
 * One-shot recognizer: starts on the active mic stream, resolves when the
 * speech engine emits its first final result, errors out, or the caller
 * aborts via the returned `abort` function.
 *
 * The returned abort function is safe to call at any time and idempotent.
 */
export interface RecognitionSession {
  result: Promise<RecognitionResult>;
  /** The user finished speaking: ask the engine for its final result now,
   *  and give up after a short grace period if it never answers. */
  stop: () => void;
  abort: () => void;
}

const STOP_GRACE_MS = 2500;

export function startRecognition(lang = "zh-CN", maxSeconds = 9): RecognitionSession {
  const Ctor = getCtor();
  if (!Ctor) {
    return {
      result: Promise.resolve({ transcript: "", confidence: 0, supported: false }),
      stop: () => undefined,
      abort: () => undefined,
    };
  }

  const recognizer = new Ctor();
  recognizer.lang = lang;
  recognizer.continuous = false;
  recognizer.interimResults = false;
  recognizer.maxAlternatives = 1;

  let settled = false;
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let giveUp: () => void = () => undefined;

  const result = new Promise<RecognitionResult>((resolve) => {
    const finish = (r: RecognitionResult) => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      try {
        recognizer.stop();
      } catch {
        // ignore — likely already stopped
      }
      resolve(r);
    };

    giveUp = () => finish({ transcript: "", confidence: 0, supported: true, error: "timeout" });

    recognizer.onresult = (event) => {
      const final = event.results[0];
      if (!final) {
        finish({ transcript: "", confidence: 0, supported: true });
        return;
      }
      const best = final[0];
      finish({
        transcript: (best.transcript || "").trim(),
        confidence: best.confidence || 0,
        supported: true,
      });
    };
    recognizer.onerror = (event) => {
      finish({
        transcript: "",
        confidence: 0,
        supported: true,
        error: event.error || "unknown",
      });
    };
    recognizer.onend = () => {
      // If we end without a result (silence), resolve as no-speech.
      finish({ transcript: "", confidence: 0, supported: true, error: "no-speech" });
    };

    try {
      recognizer.start();
    } catch (e) {
      finish({
        transcript: "",
        confidence: 0,
        supported: true,
        error: e instanceof Error ? e.message : "start_failed",
      });
      return;
    }

    timeout = setTimeout(giveUp, maxSeconds * 1000);
  });

  const stop = () => {
    if (settled) return;
    try {
      recognizer.stop();
    } catch {
      // ignore — likely already stopped
    }
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(giveUp, STOP_GRACE_MS);
  };

  const abort = () => {
    if (settled) return;
    try {
      recognizer.abort();
    } catch {
      // ignore
    }
  };

  return { result, stop, abort };
}

export function stripPunctuation(s: string): string {
  return s.replace(/[\s　、。，！？.,!?]/g, "");
}
