import { useCallback, useEffect, useRef, useState } from "react";
import type { MicFault } from "@/hooks/useRecorder";
import { listenAloud, warmWords } from "@/lib/ear";
import type { Said } from "@/lib/said";
import { Utterances, type Utterance } from "@/lib/utterances";

/**
 * Listens while the learner follows the mouth, and judges every utterance on
 * this device. There is no recorder and no file: the samples go from the
 * microphone to the worker in this page and are dropped once judged. Nothing
 * is stored or sent, and the microphone closes with the camera.
 */
export interface VoiceCheck {
  state: "off" | "opening" | "on";
  fault: MicFault | null;
  speaking: boolean;
  judging: boolean;
  start: () => Promise<void>;
  stop: () => void;
  /** Hears nothing for some seconds, while the page itself plays a voice. */
  mute: (seconds: number) => void;
}

interface Options {
  hanzi: string;
  /** Null is the whole sentence. */
  index: number | null;
  /** Seconds the longest answer may take. */
  longest: number;
  /** When the utterance ended; both times on the performance.now() clock, in seconds. */
  onVoice: (from: number, to: number) => void;
  onSaid: (said: Said | "failed") => void;
  /** What was heard, at 16 kHz, before it is judged. */
  onSound?: (sound: Float32Array) => void;
  /** Closes the microphone after the first utterance. */
  once?: boolean;
}

const now = () => performance.now() / 1000;

/** To the 16 kHz the networks hear in, without leaving memory. */
async function to16k(sound: Float32Array, rate: number): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, Math.ceil((sound.length * 16_000) / rate), 16_000);
  const buffer = ctx.createBuffer(1, sound.length, rate);
  buffer.getChannelData(0).set(sound);
  const node = ctx.createBufferSource();
  node.buffer = buffer;
  node.connect(ctx.destination);
  node.start();
  return (await ctx.startRendering()).getChannelData(0);
}

export function useVoiceCheck(options: Options): VoiceCheck {
  const { hanzi, index, longest } = options;
  const latest = useRef(options);
  latest.current = options;
  const [state, setState] = useState<VoiceCheck["state"]>("off");
  const [fault, setFault] = useState<MicFault | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [judging, setJudging] = useState(false);
  const open = useRef<{ stream: MediaStream; ctx: AudioContext } | null>(null);
  const cutter = useRef<Utterances | null>(null);
  const deafUntil = useRef(0);
  /** Goes up whenever what was heard before no longer counts. */
  const turn = useRef(0);
  /** Goes up whenever the microphone is asked to close. */
  const session = useRef(0);

  const forget = useCallback(() => {
    turn.current++;
    cutter.current = null;
    setSpeaking(false);
    setJudging(false);
  }, []);

  const close = useCallback(() => {
    session.current++;
    const live = open.current;
    open.current = null;
    live?.stream.getTracks().forEach((t) => t.stop());
    void live?.ctx.close().catch(() => undefined);
    setState("off");
  }, []);
  const stop = useCallback(() => {
    close();
    forget();
  }, [close, forget]);

  const judge = useCallback(async ({ sound, voiced, rest }: Utterance, rate: number) => {
    const { hanzi, index, onVoice, once } = latest.current;
    const mine = ++turn.current;
    const end = now() - rest;
    onVoice(end - voiced, end);
    setJudging(true);
    if (once) {
      close();
      cutter.current = null;
      setSpeaking(false);
    }
    const said = await to16k(sound, rate)
      .then((x) => {
        if (mine === turn.current) latest.current.onSound?.(x);
        return listenAloud(hanzi, index, x);
      })
      .catch(() => "failed" as const);
    if (mine !== turn.current) return;
    setJudging(false);
    latest.current.onSaid(said);
  }, [close]);

  const start = useCallback(async () => {
    if (open.current) return;
    const mine = ++session.current;
    setFault(null);
    setState("opening");
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    try {
      warmWords();
      ctx = new AudioContext();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
      });
      await ctx.audioWorklet.addModule("/voice-tap.js");
      await ctx.resume();
      if (mine !== session.current) throw null; // closed while the browser was asking
      const tap = new AudioWorkletNode(ctx, "voice-tap", { numberOfOutputs: 0 });
      const { sampleRate } = ctx;
      tap.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (mine !== session.current) return;
        if (now() < deafUntil.current) return cutter.current?.reset();
        const { index, longest } = latest.current;
        // In a sentence people stop to breathe.
        cutter.current ??= new Utterances(sampleRate, index === null ? 0.7 : 0.4, longest);
        const done = cutter.current.push(data);
        setSpeaking(cutter.current.speaking);
        if (done) void judge(done, sampleRate);
      };
      ctx.createMediaStreamSource(stream).connect(tap);
      stream.getTracks()[0].addEventListener("ended", stop);
      open.current = { stream, ctx };
      setState("on");
    } catch (err) {
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => undefined);
      if (mine !== session.current) return;
      setFault(stream ? "failed" : "denied");
      setState("off");
    }
  }, [judge, stop]);

  const mute = useCallback((seconds: number) => {
    // A little longer than the sound itself: a room echoes.
    deafUntil.current = now() + seconds + 0.3;
  }, []);

  // What was said for one syllable says nothing about the next.
  useEffect(forget, [forget, hanzi, index, longest]);

  useEffect(() => {
    const onHide = () => document.hidden && stop();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      stop();
    };
  }, [stop]);

  return { state, fault, speaking, judging, start, stop, mute };
}
