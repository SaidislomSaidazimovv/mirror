const RATE = 16_000;

/** A four-syllable "sentence" with a clear pitch line per syllable, each on its
 *  own vowel, so that two of them can be lined up. */
export function say(pitches: [from: number, to: number][], seconds = 0.3) {
  const vowels = [[700, 1200], [350, 2300], [450, 800], [320, 1000]];
  const gap = 0.05;
  const lead = 0.25;
  const n = Math.round((lead * 2 + pitches.length * (seconds + gap)) * RATE);
  const sound = new Float32Array(n);
  const spans = pitches.map(([from, to], k): [number, number] => {
    const start = lead + k * (seconds + gap);
    let phase = 0;
    for (let i = 0; i < seconds * RATE; i++) {
      const at = i / (seconds * RATE);
      const hz = from + (to - from) * at;
      phase += (2 * Math.PI * hz) / RATE;
      let v = 0;
      for (let h = 1; h * hz < 4000; h++) {
        const level = vowels[k % 4].reduce((a, f) => a + 1 / (1 + ((h * hz - f) / 120) ** 2), 0.02);
        v += level * Math.sin(h * phase);
      }
      sound[Math.round(start * RATE) + i] = 0.12 * v * Math.min(1, at * 12, (1 - at) * 12);
    }
    return [start, start + seconds];
  });
  return { sound, spans };
}

export function wav(sound: Float32Array): string {
  const b = Buffer.alloc(44 + sound.length * 2);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + sound.length * 2, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24);
  b.writeUInt32LE(RATE * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(sound.length * 2, 40);
  sound.forEach((v, i) => b.writeInt16LE(Math.max(-1, Math.min(1, v)) * 32767, 44 + i * 2));
  return b.toString("base64");
}

/** 天来我去: tones 1, 2, 3, 4. */
export const RIGHT: [number, number][] = [[245, 245], [175, 240], [160, 128], [260, 140]];
