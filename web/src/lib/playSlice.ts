import type { Span } from "@/lib/lineUp";

const decoded = new Map<string, Promise<AudioBuffer>>();
let ctx: AudioContext | null = null;
let playing: AudioBufferSourceNode[] = [];

function load(url: string): Promise<AudioBuffer> {
  let clip = decoded.get(url);
  if (!clip) {
    clip = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((b) => ctx!.decodeAudioData(b));
    decoded.set(url, clip);
    clip.catch(() => decoded.delete(url));
  }
  return clip;
}

/** Plays pieces of recordings one after another, a short breath apart. Gives
 *  the seconds until the last one ends. */
export async function playSlices(slices: { url: string; span: Span }[]): Promise<number> {
  ctx ??= new AudioContext();
  void ctx.resume();
  const clips = await Promise.all(slices.map((s) => load(s.url)));
  playing.forEach((n) => n.stop());
  playing = [];
  let at = ctx.currentTime + 0.03;
  slices.forEach(({ span }, i) => {
    // A little either side, so that a first consonant is not cut off.
    const from = Math.max(0, span[0] - 0.05);
    const length = Math.max(0.12, span[1] + 0.05 - from);
    const node = ctx!.createBufferSource();
    const gain = ctx!.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(1, at + 0.015);
    gain.gain.setValueAtTime(1, at + length - 0.03);
    gain.gain.linearRampToValueAtTime(0, at + length);
    node.buffer = clips[i];
    node.connect(gain).connect(ctx!.destination);
    node.start(at, from, length);
    playing.push(node);
    at += length + 0.3;
  });
  return at - 0.3 - ctx.currentTime;
}
