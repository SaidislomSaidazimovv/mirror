import { wavOf } from "@/lib/audio";
import type { EarAnswer, EarJob, EarTask, EarTasks } from "@/lib/ear.worker";
import type { Span } from "@/lib/lineUp";
import { decodeMono, type PitchPoint } from "@/lib/pitch";
import type { NoTones, TakeResult, ToneReport } from "@/lib/toneScore";

let worker: Worker | null = null;
let last = 0;

function ear(): Worker {
  worker ??= new Worker(new URL("./ear.worker.ts", import.meta.url), { type: "module" });
  return worker;
}

/** Fetches the networks while the learner is still reading. */
export const warmEar = () => ear().postMessage("warm");
/** And the one that knows which syllable was said, for the camera. */
export const warmWords = () => ear().postMessage("warm words");

function ask<K extends EarTask>(task: K, args: EarTasks[K]["ask"]): Promise<EarTasks[K]["answer"]> {
  const id = ++last;
  const w = ear();
  return new Promise((resolve, reject) => {
    const done = () => {
      w.removeEventListener("message", onMessage);
      w.removeEventListener("error", onError);
    };
    const onMessage = ({ data }: MessageEvent<EarAnswer>) => {
      if (data.id !== id) return;
      done();
      if (data.error) reject(new Error(data.error));
      else resolve(data.answer as EarTasks[K]["answer"]);
    };
    const onError = (e: ErrorEvent) => {
      done();
      worker = null;
      reject(new Error(e.message));
    };
    w.addEventListener("message", onMessage);
    w.addEventListener("error", onError);
    w.postMessage({ id, task, ask: args } as EarJob);
  });
}

/** Scores the tones of a recording; `modelUrl` adds the model's lines. */
export async function measureTones(
  hanzi: string,
  yourUrl: string,
  modelUrl: string | null,
  present: boolean[]
): Promise<ToneReport | NoTones> {
  const [you, model] = await Promise.all([decodeMono(yourUrl), modelUrl ? decodeMono(modelUrl) : null]);
  return ask("score", [hanzi, you, model, present]);
}

/** Scores one syllable said again, against the voice of the whole attempt. */
export async function measureTake(hanzi: string, index: number, spans: Span[], attemptUrl: string, takeUrl: string): Promise<TakeResult> {
  const [before, take] = await Promise.all([decodeMono(attemptUrl), decodeMono(takeUrl)]);
  return ask("take", [hanzi, index, spans, before, take]);
}

/** Judges what is said in front of the camera. The sound is at 16 kHz. */
export const listenAloud = (hanzi: string, index: number | null, sound: Float32Array) => ask("said", [hanzi, index, sound]);

/** The melody of a sound at 16 kHz; needs no network. */
export const lineOf = (sound: Float32Array) => ask("line", [sound]);

/** Full enough for a voice; the measuring itself needs 16 kHz. */
const PLAY_RATE = 48_000;

/** A playable copy of the attempt with one tone set right. */
export async function correctAttempt(attemptUrl: string, span: Span, tone: number): Promise<{ url: string; line: PitchPoint[]; span: Span } | null> {
  const [heard, sound] = await Promise.all([decodeMono(attemptUrl), decodeMono(attemptUrl, PLAY_RATE)]);
  const right = await ask("correct", [heard, sound, PLAY_RATE, span, tone]);
  return right && { url: URL.createObjectURL(wavOf(right.sound, PLAY_RATE)), line: right.line, span: right.span };
}
