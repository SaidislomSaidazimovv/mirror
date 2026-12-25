/**
 * Real lip tracking via MediaPipe Face Landmarker.
 *
 * Lazily loads `@mediapipe/tasks-vision` + the WASM-backed model from
 * Google's CDN on first use. Per frame, runs the detector against the
 * provided <video> and returns the lip-outline landmarks (normalized to
 * [0,1]) plus how well the mouth follows the avatar (see movementMatch).
 *
 * Why not @mediapipe/face_mesh (the old API): it's deprecated and ships
 * with the old solution API that doesn't run on top of Tasks-Vision's
 * WebGL backend.
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { movementMatch, type MouthSample } from "@/lib/movementMatch";

export interface LipFrame {
  /** Outer lip outline polygon (normalized coords). */
  outer: { x: number; y: number }[];
  /** Inner lip outline polygon (normalized coords). */
  inner: { x: number; y: number }[];
  /** Full 468-point face mesh, normalized to [0,1]. Lets the renderer
   *  draw a complete face overlay instead of bare lip lines. */
  all: { x: number; y: number }[];
  /** Face oval outline (the jaw + forehead boundary). */
  faceOval: { x: number; y: number }[];
  /** Left/right eye outlines. */
  leftEye: { x: number; y: number }[];
  rightEye: { x: number; y: number }[];
  /** Left/right brow outlines. */
  leftBrow: { x: number; y: number }[];
  rightBrow: { x: number; y: number }[];
  /** Nose centerline. */
  nose: { x: number; y: number }[];
  /** Vertical opening of the lips as a share of face height. */
  openness: number;
  /** Width of the lips (0..1, normalized to face width). */
  width: number;
}

export interface LipTrackerOptions {
  /** The avatar's jaw opening at a performance.now() time in seconds. */
  targetAt: (t: number) => number;
  /** Seconds of movement each score looks at: at least one avatar loop. */
  windowSec: number;
}

export interface LipTrackerResult {
  ready: boolean;
  error: string | null;
  /** Latest detected frame, or null until a face is found. */
  frame: LipFrame | null;
  /** 0..100: how closely the mouth follows the avatar. */
  alignment: number;
  /** Mouth opening over the scoring window, updated in place. */
  samples: RefObject<MouthSample[]>;
  attach: (video: HTMLVideoElement) => void;
  detach: () => void;
}

// MediaPipe Face Mesh — standard topology landmark indices.
// Source: https://developers.google.com/mediapipe/solutions/vision/face_landmarker
const OUTER_LIP_IDX = [
  61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185,
];
const INNER_LIP_IDX = [
  78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191,
];
// Face oval — jaw line + forehead boundary, walked clockwise from the
// top-centre. Closes back to start so the overlay can stroke a clean
// continuous outline.
const FACE_OVAL_IDX = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379,
  378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127,
  162, 21, 54, 103, 67, 109,
];
const LEFT_EYE_IDX = [
  33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246,
];
const RIGHT_EYE_IDX = [
  263, 249, 390, 373, 374, 380, 381, 382, 362, 466, 388, 387, 386, 385, 384, 398,
];
const LEFT_BROW_IDX = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const RIGHT_BROW_IDX = [336, 296, 334, 293, 300, 276, 283, 282, 295, 285];
const NOSE_IDX = [168, 6, 197, 195, 5, 4, 1, 19, 94, 2];

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
// Keep in step with the installed package version.
const WASM_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm";

let landmarkerPromise: Promise<FaceLandmarker> | null = null;

async function getLandmarker(): Promise<FaceLandmarker> {
  if (landmarkerPromise) return landmarkerPromise;
  landmarkerPromise = (async () => {
    const vision = await import("@mediapipe/tasks-vision");
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM_BASE);
    const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
      outputFaceBlendshapes: false,
      runningMode: "VIDEO",
      numFaces: 1,
    });
    return landmarker;
  })();
  return landmarkerPromise;
}

export function useLipTracker(opts: LipTrackerOptions): LipTrackerResult {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const samplesRef = useRef<MouthSample[]>([]);
  const scoredAtRef = useRef(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const rafRef = useRef<number | null>(null);
  const stoppedRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [frame, setFrame] = useState<LipFrame | null>(null);
  const [alignment, setAlignment] = useState(0);

  const tick = useCallback(() => {
    const video = videoRef.current;
    const landmarker = landmarkerRef.current;
    if (!video || !landmarker || stoppedRef.current) return;
    if (video.readyState < 2) {
      rafRef.current = requestAnimationFrame(tick);
      return;
    }
    try {
      const result = landmarker.detectForVideo(video, performance.now());
      const faces = result.faceLandmarks;
      if (faces && faces.length > 0) {
        const lm = faces[0];
        const pick = (idxs: number[]) => idxs.map((i) => ({ x: lm[i].x, y: lm[i].y }));
        const all = lm.map((p) => ({ x: p.x, y: p.y }));
        // Openness = vertical distance between upper-inner (13) and
        // lower-inner (14). Width = corner-to-corner (61 ↔ 291).
        const openness =
          Math.abs(lm[13].y - lm[14].y) / Math.max(0.01, Math.abs(lm[10].y - lm[152].y));
        const width = Math.abs(lm[61].x - lm[291].x);
        setFrame({
          outer: pick(OUTER_LIP_IDX),
          inner: pick(INNER_LIP_IDX),
          all,
          faceOval: pick(FACE_OVAL_IDX),
          leftEye: pick(LEFT_EYE_IDX),
          rightEye: pick(RIGHT_EYE_IDX),
          leftBrow: pick(LEFT_BROW_IDX),
          rightBrow: pick(RIGHT_BROW_IDX),
          nose: pick(NOSE_IDX),
          openness,
          width,
        });

        const now = performance.now() / 1000;
        const { targetAt, windowSec } = optsRef.current;
        const samples = samplesRef.current;
        samples.push({ t: now, open: openness });
        while (now - samples[0].t > windowSec) samples.shift();
        // Wait for a full window: a short stretch can match by chance.
        if (now - scoredAtRef.current > 0.2) {
          scoredAtRef.current = now;
          const full = now - samples[0].t > windowSec * 0.9;
          setAlignment(full ? movementMatch(samples, targetAt) : 0);
        }
      }
    } catch (e) {
      // Skip the frame; transient detector errors are not fatal.
      void e;
    }
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const attach = useCallback(
    (video: HTMLVideoElement) => {
      videoRef.current = video;
      stoppedRef.current = false;
      setError(null);
      getLandmarker()
        .then((lm) => {
          landmarkerRef.current = lm;
          setReady(true);
          rafRef.current = requestAnimationFrame(tick);
        })
        .catch((err) => {
          console.error("FaceLandmarker init failed", err);
          setError("Could not load the lip tracker (network or WebGL).");
        });
    },
    [tick]
  );

  const detach = useCallback(() => {
    stoppedRef.current = true;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    videoRef.current = null;
    // We deliberately keep `landmarkerRef`/promise warm — re-attaching
    // is much faster than re-initializing the WASM model.
  }, []);

  useEffect(() => () => detach(), [detach]);

  return { ready, error, frame, alignment, samples: samplesRef, attach, detach };
}
