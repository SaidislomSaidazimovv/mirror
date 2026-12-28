/**
 * Cuts a running microphone into utterances, so that nobody has to press a
 * button with their face in front of a camera. Only the last moments are held,
 * in memory; everything before them is dropped as new sound comes in.
 */
export interface Utterance {
  sound: Float32Array;
  /** Seconds the voice lasted, and seconds of silence after it. */
  voiced: number;
  rest: number;
}

/** Seconds kept from before the voice rose, for a soft first consonant. */
const LEAD = 0.3;
/** Seconds a sound lasts at least; a click is shorter. */
const LEAST = 0.08;
/** Quieter than this is silence in any room. */
const FLOOR = 0.006;
const ABOVE = 3;

const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

export class Utterances {
  private kept: Float32Array[] = [];
  private levels: number[] = [];
  private noise = FLOOR / ABOVE;
  private loud = 0;
  private quiet = 0;
  /** Whether someone is speaking right now. */
  speaking = false;

  constructor(
    private rate: number,
    /** Seconds of silence that end an utterance, and the longest one there is. */
    private rest: number,
    private longest: number
  ) {}

  reset() {
    this.kept = [];
    this.levels = [];
    this.loud = this.quiet = 0;
    this.speaking = false;
  }

  push(piece: Float32Array): Utterance | null {
    const level = rms(piece);
    const seconds = piece.length / this.rate;
    this.kept.push(piece);
    this.levels.push(level);
    const starts = Math.max(FLOOR, this.noise * ABOVE);

    if (!this.speaking) {
      this.loud = level > starts ? this.loud + seconds : 0;
      // The room is known at once when it is quieter, slowly when it is louder.
      this.noise = level < this.noise ? (this.noise + level) / 2 : Math.min(level, this.noise * (1 + seconds));
      if (this.loud >= LEAST) {
        this.speaking = true;
        this.quiet = 0;
      } else {
        const most = Math.ceil((LEAD + this.loud) / seconds);
        while (this.kept.length > most) {
          this.kept.shift();
          this.levels.shift();
        }
      }
      return null;
    }

    this.loud += seconds;
    this.quiet = level < starts / 2 ? this.quiet + seconds : 0;
    const cut = this.loud >= this.longest;
    if (this.quiet < this.rest && !cut) return null;

    const sound = new Float32Array(this.kept.reduce((n, p) => n + p.length, 0));
    this.kept.reduce((at, p) => (sound.set(p, at), at + p.length), 0);
    const done = { sound, voiced: this.loud - this.quiet, rest: this.quiet };
    // Something that never stops is the room, not a syllable.
    if (cut) this.noise = Math.max(this.noise, [...this.levels].sort((a, b) => a - b)[Math.floor(this.levels.length / 10)]);
    this.reset();
    return done;
  }
}
