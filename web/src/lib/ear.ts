import type { EarAnswer, EarJob } from "@/lib/ear.worker";
import { decodeMono } from "@/lib/pitch";
import type { NoTones, ToneReport } from "@/lib/toneScore";

let worker: Worker | null = null;
let last = 0;

function ear(): Worker {
  worker ??= new Worker(new URL("./ear.worker.ts", import.meta.url), { type: "module" });
  return worker;
}

/** Fetches the networks while the learner is still reading. */
export const warmEar = () => ear().postMessage("warm");

/** Scores the tones of a recording; `modelUrl` adds the model's lines. */
export async function measureTones(
  hanzi: string,
  yourUrl: string,
  modelUrl: string | null,
  present: boolean[]
): Promise<ToneReport | NoTones> {
  const [you, model] = await Promise.all([decodeMono(yourUrl), modelUrl ? decodeMono(modelUrl) : null]);
  const job: EarJob = { id: ++last, hanzi, you, model, present };
  const w = ear();
  return new Promise((resolve, reject) => {
    const done = () => {
      w.removeEventListener("message", onMessage);
      w.removeEventListener("error", onError);
    };
    const onMessage = ({ data }: MessageEvent<EarAnswer>) => {
      if (data.id !== job.id) return;
      done();
      if (data.report) resolve(data.report);
      else reject(new Error(data.error));
    };
    const onError = (e: ErrorEvent) => {
      done();
      worker = null;
      reject(new Error(e.message));
    };
    w.addEventListener("message", onMessage);
    w.addEventListener("error", onError);
    w.postMessage(job);
  });
}
