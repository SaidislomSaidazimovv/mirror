import { readNets, type Nets } from "@/lib/nets";
import { listenTo, type Said } from "@/lib/said";
import { pitchContour, type PitchPoint } from "@/lib/pitch";
import { scoreTake, scoreTones, type NoTones, type TakeResult, type ToneReport } from "@/lib/toneScore";
import { correctTone, type Corrected } from "@/lib/voice";

/** What can be asked, and what comes back. */
export interface EarTasks {
  /** Every tone of an attempt. */
  score: { ask: Parameters<typeof scoreTones> extends [unknown, ...infer A] ? A : never; answer: ToneReport | NoTones };
  /** One syllable said again. */
  take: { ask: Parameters<typeof scoreTake> extends [unknown, ...infer A] ? A : never; answer: TakeResult };
  /** A syllable or the sentence, said in front of the camera. */
  said: { ask: Parameters<typeof listenTo> extends [unknown, ...infer A] ? A : never; answer: Said };
  /** The melody of a sound at 16 kHz, for drawing. */
  line: { ask: [sound: Float32Array]; answer: PitchPoint[] };
  /** The attempt with one tone set right; null when it cannot be done. */
  correct: { ask: Parameters<typeof correctTone>; answer: Corrected | null };
}
export type EarTask = keyof EarTasks;
/** Matched by id. */
export type EarJob = { [K in EarTask]: { id: number; task: K; ask: EarTasks[K]["ask"] } }[EarTask];
export type EarAnswer = { id: number; answer?: EarTasks[EarTask]["answer"]; error?: string };

// Listening takes up to a second on a phone; here it does not freeze the page.
const load = async (file: string) => {
  const res = await fetch(`/models/${file}`);
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return readNets(await res.arrayBuffer());
};
/** Fetched once; a dropped connection is retried next time. */
const once = (get: () => Promise<Nets>) => {
  let nets: Promise<Nets> | null = null;
  return () => {
    nets ??= get();
    nets.catch(() => (nets = null));
    return nets;
  };
};
const ear = once(() => load("ear.bin"));
/** The same tones, with a larger network for which syllable was said. Only the
 *  camera needs it. */
const words = once(async () => {
  const [{ tones }, { sounds }] = await Promise.all([ear(), load("words.bin")]);
  return { sounds, tones };
});

self.onmessage = async ({ data }: MessageEvent<EarJob | "warm" | "warm words">) => {
  if (typeof data !== "string" && data.task === "correct") {
    // Needs no network, so it also works where they did not load.
    return self.postMessage(await run(data.id, () => correctTone(...data.ask)));
  }
  if (typeof data !== "string" && data.task === "line") return self.postMessage(await run(data.id, () => pitchContour(...data.ask)));
  const ready = data === "warm words" || (typeof data !== "string" && data.task === "said") ? words() : ear();
  if (typeof data === "string") return;
  self.postMessage(
    await run(data.id, async () => {
      if (data.task === "said") return listenTo(await ready, ...data.ask);
      return data.task === "take" ? scoreTake(await ready, ...data.ask) : scoreTones(await ready, ...data.ask);
    })
  );
};

async function run(id: number, work: () => EarAnswer["answer"] | Promise<EarAnswer["answer"]>): Promise<EarAnswer> {
  try {
    return { id, answer: await work() };
  } catch (err) {
    return { id, error: String(err) };
  }
}
