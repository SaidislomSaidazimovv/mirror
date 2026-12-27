import { wavOf } from "@/lib/audio";
import { decodeMono } from "@/lib/pitch";
import { dayOf, keyOf, useProgress } from "@/lib/progress";
import type { ToneResult } from "@/lib/toneScore";

/**
 * The learner's own hard syllables, the first time and the latest, so that a
 * change can be heard. Only with consent, only on this device (IndexedDB), and
 * only the syllable with its neighbours, never the whole recording.
 */
export interface Clip {
  at: number;
  ok: boolean;
  wav: Blob;
}

export interface Pair {
  key: string;
  first: Clip;
  last: Clip;
}

const RATE = 16_000;

const done = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const open = indexedDB.open("mirror-voice", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("clips", { keyPath: "key" });
  const db = await done(open);
  const tx = db.transaction("clips", mode);
  tx.oncomplete = tx.onabort = () => db.close();
  return tx.objectStore("clips");
}

export async function loadClips(): Promise<Map<string, Pair>> {
  const all: Pair[] = await done((await store("readonly")).getAll());
  return new Map(all.map((p) => [p.key, p]));
}

export async function clearClips(): Promise<void> {
  await done((await store("readwrite")).clear());
}

/** Keeps the syllables of an attempt that the learner is working on. */
export async function keepClips(results: ToneResult[], attemptUrl: string): Promise<void> {
  const { keepVoice, syllables } = useProgress.getState();
  if (!keepVoice) return;
  const sound = await decodeMono(attemptUrl, RATE);
  const cuts = results.flatMap(({ syllable, you }, i) => {
    const key = keyOf(syllable);
    const list = syllables[key]?.list;
    const latest = list?.[list.length - 1];
    if (!latest || dayOf(latest.at) !== dayOf(Date.now())) return [];
    const from = results[i - 1]?.you[0] ?? you[0] - 0.1;
    const to = results[i + 1]?.you[1] ?? you[1] + 0.1;
    const wav = wavOf(sound.slice(Math.max(0, from * RATE), to * RATE), RATE);
    return [{ key, clip: { ...latest, wav } }];
  });
  // Consent may have been taken back while the recording was decoded.
  if (!cuts.length || !useProgress.getState().keepVoice) return;
  const known = await loadClips();
  const clips = await store("readwrite");
  await Promise.all(cuts.map(({ key, clip }) => done(clips.put({ key, first: known.get(key)?.first ?? clip, last: clip }))));
}
