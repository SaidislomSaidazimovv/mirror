import type { Grid } from "@/lib/hearing";
import type { Span } from "@/lib/lineUp";

/**
 * Runs the networks trained by tools/train-tones (see nets.py there).
 * `sounds` hears which consonant or vowel is said in each frame. `tones` gets
 * pitch and loudness only, never the word, so it cannot guess the tone from it;
 * there are two of these, one of them taught by learners, and they are averaged.
 */
interface Dense {
  rows: number;
  cols: number;
  w: Float32Array;
  b: Float32Array;
}

interface Body {
  in: Dense;
  blocks: { conv: Dense; sum: Dense; out: Dense }[];
}

interface ToneNet {
  body: Body;
  cut: Dense;
  talk: Dense[];
  out: Dense;
}

export interface Nets {
  sounds: { body: Body; out: Dense };
  tones: ToneNet[];
}

const DILATIONS = [1, 2, 4, 8, 1];
const PIECES = 4;

/** Weights come as one byte each with a scale per output, written by
 *  tools/train-tones/export.py: [rows, cols] then scales, biases, bytes. */
export function readNets(file: ArrayBuffer): Nets {
  let at = 0;
  const dense = (): Dense => {
    const [rows, cols] = new Uint32Array(file, at, 2);
    const scale = new Float32Array(file, at + 8, cols);
    const b = new Float32Array(file, at + 8 + cols * 4, cols);
    const bytes = new Int8Array(file, at + 8 + cols * 8, rows * cols);
    at += 8 + cols * 8 + rows * cols;
    at += (4 - (at % 4)) % 4;
    return { rows, cols, b, w: Float32Array.from(bytes, (v, i) => v * scale[i % cols]) };
  };
  const body = (): Body => ({ in: dense(), blocks: DILATIONS.map(() => ({ conv: dense(), sum: dense(), out: dense() })) });
  const sounds = { body: body(), out: dense() };
  const tones: ToneNet[] = [];
  while (at < file.byteLength) tones.push({ body: body(), cut: dense(), talk: [dense(), dense()], out: dense() });
  return { sounds, tones };
}

/** out = x · w + b for one row, where x is given in parts laid end to end. */
function apply(d: Dense, parts: (Float32Array | null)[], out: Float32Array) {
  out.set(d.b);
  const { cols, w } = d;
  let row = 0;
  const size = d.rows / parts.length;
  for (const x of parts) {
    if (x) {
      for (let i = 0; i < size; i++) {
        const v = x[i];
        if (v === 0) continue;
        const from = (row + i) * cols;
        for (let c = 0; c < cols; c++) out[c] += v * w[from + c];
      }
    }
    row += size;
  }
}

const relu = (x: Float32Array) => {
  for (let i = 0; i < x.length; i++) if (x[i] < 0) x[i] = 0;
};

const rowsOf = ({ rows, cols, v }: Grid) => Array.from({ length: rows }, (_, r) => v.subarray(r * cols, (r + 1) * cols));

function run(body: Body, x: Grid): Float32Array[] {
  const width = body.in.cols;
  const input = rowsOf(x);
  const n = input.length;
  const h = input.map((row, t) => {
    const out = new Float32Array(width);
    apply(body.in, [input[t - 1] ?? null, row, input[t + 1] ?? null], out);
    relu(out);
    return out;
  });
  const hidden = new Float32Array(width);
  body.blocks.forEach((block, k) => {
    const d = DILATIONS[k];
    // Every frame knows the whole recording: how high this voice is, how loud the room.
    const all = new Float32Array(width * 2);
    for (let c = 0; c < width; c++) {
      let mean = 0;
      let square = 0;
      for (const row of h) mean += row[c] / n;
      for (const row of h) square += (row[c] - mean) ** 2 / n;
      all[c] = mean;
      all[width + c] = Math.sqrt(square + 1e-5);
    }
    const g = new Float32Array(width);
    apply(block.sum, [all], g);
    const add = h.map((row, t) => {
      apply(block.conv, [h[t - d] ?? null, row, h[t + d] ?? null], hidden);
      for (let c = 0; c < width; c++) hidden[c] += g[c];
      relu(hidden);
      const out = new Float32Array(width);
      apply(block.out, [hidden], out);
      return out;
    });
    add.forEach((row, t) => row.forEach((v, c) => (h[t][c] += v)));
  });
  return h;
}

/** Log chance of every unit (lib/units.ts) in every frame. */
export function sounds({ sounds: net }: Nets, mel: Grid): Float32Array[] {
  return run(net.body, mel).map((row) => {
    const out = new Float32Array(net.out.cols);
    apply(net.out, [row], out);
    const top = Math.max(...out);
    const sum = Math.log(out.reduce((s, v) => s + Math.exp(v - top), 0));
    return out.map((v) => v - top - sum);
  });
}

/** Chance of each tone 0-4 for every syllable; spans are in seconds. */
export function tones({ tones: nets }: Nets, melody: Grid, spans: Span[]): number[][] {
  const said = nets.map((net) => logOdds(net, melody, spans));
  return spans.map((_, i) => {
    const e = [0, 1, 2, 3, 4].map((t) => Math.exp(said.reduce((s, net) => s + net[i][t], 0) / nets.length));
    const sum = e.reduce((s, v) => s + v, 0);
    return e.map((v) => v / sum);
  });
}

function logOdds(net: ToneNet, melody: Grid, spans: Span[]): number[][] {
  const h = run(net.body, melody);
  const width = net.body.in.cols;
  const n = h.length;
  const sizes = spans.map(([a, b]) => Math.log(Math.max((b - a) * 100, 1)));
  const usual = sizes.reduce((s, v) => s + v, 0) / sizes.length;
  let row = spans.map(([a, b], i) => {
    const x = new Float32Array(width * PIECES + 1);
    for (let q = 0; q < PIECES; q++) {
      const edge = (k: number) => Math.min(n, Math.max(0, (a + ((b - a) * k) / PIECES) * 100));
      const [from, to] = [edge(q), edge(q + 1)];
      const size = Math.max(to - from, 1e-3);
      for (let t = Math.floor(from); t < Math.min(n, Math.ceil(to)); t++) {
        const part = (Math.min(to, t + 1) - Math.max(from, t)) / size;
        for (let c = 0; c < width; c++) x[q * width + c] += h[t][c] * part;
      }
    }
    x[width * PIECES] = sizes[i] - usual;
    const out = new Float32Array(width);
    apply(net.cut, [x], out);
    relu(out);
    return out;
  });
  for (const talk of net.talk) {
    row = row.map((x, i) => {
      const out = new Float32Array(width);
      apply(talk, [row[i - 1] ?? null, x, row[i + 1] ?? null], out);
      relu(out);
      return out.map((v, c) => v + x[c]);
    });
  }
  return row.map((x) => {
    const out = new Float32Array(5);
    apply(net.out, [x], out);
    const top = Math.max(...out);
    return Array.from(out, (v) => v - top);
  });
}
