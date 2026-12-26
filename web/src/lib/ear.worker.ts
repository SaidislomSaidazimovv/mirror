import { readNets, type Nets } from "@/lib/nets";
import { scoreTones, type NoTones, type ToneReport } from "@/lib/toneScore";

/** One attempt to score, and its answer, matched by id. */
export interface EarJob {
  id: number;
  hanzi: string;
  you: Float32Array;
  model: Float32Array | null;
  present: boolean[];
}
export type EarAnswer = { id: number; report?: ToneReport | NoTones; error?: string };

// Listening takes up to a second on a phone; here it does not freeze the page.
let nets: Promise<Nets> | null = null;
const load = async () => {
  const res = await fetch("/models/ear.bin");
  if (!res.ok) throw new Error(`ear.bin: ${res.status}`);
  return readNets(await res.arrayBuffer());
};

self.onmessage = async ({ data }: MessageEvent<EarJob | "warm">) => {
  nets ??= load();
  nets.catch(() => (nets = null)); // a dropped connection is retried next time
  if (data === "warm") return;
  let answer: EarAnswer;
  try {
    answer = { id: data.id, report: scoreTones(await nets, data.hanzi, data.you, data.model, data.present) };
  } catch (err) {
    answer = { id: data.id, error: String(err) };
  }
  self.postMessage(answer);
};
