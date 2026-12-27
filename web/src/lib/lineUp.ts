/** Start and end of one syllable, in seconds. */
export type Span = readonly [number, number];

/** Frames a consonant and a vowel last at least. */
const HOLD = [2, 4];

interface State {
  unit: number;
  /** Which syllable it belongs to, -1 for silence. */
  syllable: number;
  /** States one may come from; -1 means the recording may start here. */
  from: number[];
}

/** The sentence as a chain of sounds, with a pause allowed anywhere. */
function chain(units: number[][]): { states: State[]; doors: number[] } {
  const states: State[] = [{ unit: 0, syllable: -1, from: [-1, 0] }];
  let doors = [-1, 0];
  units.forEach((said, syllable) => {
    said.forEach((unit, k) => {
      const hold = HOLD[k === said.length - 1 ? 1 : 0];
      for (let h = 0; h < hold; h++) {
        const i = states.length;
        const from = h === 0 ? [...doors] : [i - 1];
        if (h === hold - 1) from.push(i);
        states.push({ unit, syllable, from });
        doors = [i];
      }
    });
    const i = states.length;
    states.push({ unit: 0, syllable: -1, from: [i - 1, i] });
    doors = [i - 1, i];
  });
  return { states, doors };
}

/**
 * Finds each syllable of a known sentence in a recording. `heard` holds the
 * log chance of every unit in every 10 ms; the best path through the sentence
 * says where each sound begins. Null when the recording is too short for it.
 */
export function lineUp(heard: Float32Array[], units: number[][]): Span[] | null {
  const { states, doors } = chain(units);
  let best = states.map((s) => (s.from.includes(-1) ? heard[0][s.unit] : -Infinity));
  const back = heard.map(() => new Int16Array(states.length));
  for (let t = 1; t < heard.length; t++) {
    best = states.map(({ unit, from }, j) => {
      let top = -Infinity;
      for (const i of from) {
        if (i >= 0 && best[i] > top) {
          top = best[i];
          back[t][j] = i;
        }
      }
      return top + heard[t][unit];
    });
  }
  let j = doors.reduce((a, b) => (best[b] > best[a] ? b : a));
  if (!Number.isFinite(best[j])) return null;
  const spans = units.map((): [number, number] => [heard.length, 0]);
  for (let t = heard.length - 1; t >= 0; t--) {
    const span = spans[states[j].syllable];
    if (span) {
      span[0] = Math.min(span[0], t);
      span[1] = Math.max(span[1], t + 1);
    }
    j = back[t][j];
  }
  return spans.map(([a, b]): Span => [a / 100, b / 100]);
}

/** Decibels under the loudest moment of a syllable at which it is over. */
const FADED = 26;
/** Decibels a sound has to stand above the noise of the room. */
const ABOVE_NOISE = 8;

/** Loudness in decibels, every 10 ms, evened out over 30 ms. */
export function loudness(sound: Float32Array, rate = 16_000): number[] {
  const hop = rate / 100;
  const power = Array.from({ length: Math.floor(sound.length / hop) }, (_, t) => {
    let sum = 0;
    for (let i = t * hop; i < (t + 1) * hop; i++) sum += sound[i] * sound[i];
    return sum / hop;
  });
  return power.map((p, t) => 10 * Math.log10((p + (power[t - 1] ?? p) + (power[t + 1] ?? p)) / 3 + 1e-9));
}

/**
 * Syllables to their full length. In slow and careful speech the aligner takes
 * the end of a long vowel, or a soft beginning, for a pause; to see, hear and
 * correct a syllable all of it is needed. Each end moves outwards while there
 * is still sound, and two neighbours meet at the quietest moment between them.
 */
export function widen(spans: Span[], level: number[]): Span[] {
  const noise = [...level].sort((a, b) => a - b)[Math.floor(level.length * 0.05)] ?? 0;
  const at = spans.map(([a, b]): [number, number] => [Math.round(a * 100), Math.round(b * 100)]);
  const floor = at.map(([a, b]) => {
    const top = level.slice(a, b).reduce((m, v) => Math.max(m, v), -90);
    // Someone who starts at once leaves no silence to measure the room by.
    return Math.max(top - FADED, Math.min(noise + ABOVE_NOISE, top - 10));
  });
  const meet = at.slice(1).map(([next], i) => {
    let low = at[i][1];
    for (let t = low; t < next; t++) if (level[t] < level[low]) low = t;
    return low;
  });
  return at.map(([a, b], i): Span => {
    const [least, most] = [meet[i - 1] ?? 0, meet[i] ?? level.length];
    while (a > least && level[a - 1] > floor[i]) a--;
    while (b < most && level[b] > floor[i]) b++;
    return [a / 100, b / 100];
  });
}
