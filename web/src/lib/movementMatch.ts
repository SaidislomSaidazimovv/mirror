/**
 * How closely the learner's mouth follows the avatar's, as 0-100.
 *
 * It is the correlation between the two opening curves, allowing the learner
 * to lag, so face size, camera distance and how wide someone opens do not
 * matter. A still mouth scores 0; so does one fixed open pose.
 */
export interface MouthSample {
  /** Seconds, on the performance.now() clock the avatar also uses. */
  t: number;
  /** Lip opening divided by face height. */
  open: number;
}

const MIN_MOVEMENT = 0.008;
/** Seconds: lips take their shape before the voice and let go after it. */
const AROUND = 0.4;

/** Share of the face height from which lips are parted. */
const PARTED = 0.02;

/** Whether a voice between two moments can have come from this mouth: it moved,
 *  or was held open as the model holds it; null when it was not seen. */
export function mouthMoved(samples: MouthSample[], from: number, to: number): boolean | null {
  const open = samples.filter((s) => s.t > from - AROUND && s.t < to + AROUND).map((s) => s.open);
  if (open.length < 5) return null;
  const mean = open.reduce((a, v) => a + v, 0) / open.length;
  return mean >= PARTED || Math.sqrt(open.reduce((a, v) => a + (v - mean) ** 2, 0) / open.length) >= MIN_MOVEMENT;
}

const MAX_LAG = 0.6;

export function movementMatch(samples: MouthSample[], targetAt: (t: number) => number): number {
  const n = samples.length;
  if (n < 20) return 0;
  const mean = samples.reduce((a, s) => a + s.open, 0) / n;
  const spread = Math.sqrt(samples.reduce((a, s) => a + (s.open - mean) ** 2, 0) / n);
  if (spread < MIN_MOVEMENT) return 0;

  let best = 0;
  for (let lag = 0; lag <= MAX_LAG; lag += 0.05) {
    const target = samples.map((s) => targetAt(s.t - lag));
    const tMean = target.reduce((a, v) => a + v, 0) / n;
    const tSpread = Math.sqrt(target.reduce((a, v) => a + (v - tMean) ** 2, 0) / n);
    if (tSpread === 0) continue;
    const cov = target.reduce((a, v, i) => a + (v - tMean) * (samples[i].open - mean), 0) / n;
    best = Math.max(best, cov / (spread * tSpread));
  }
  return Math.round(best * 100);
}
