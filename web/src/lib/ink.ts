import { splitRuns, type PitchPoint } from "@/lib/pitch";

/** The ink of the light theme and of the saved picture; `useInk` has the one on screen. */
export const INK = "#0A0A0A";
export const GOLD = "#C8932E";
export const RANGE = 9; // semitones above and below the speaker's median

const BRISTLES = 8;

/** Repeatable noise in 0..1, so a stroke looks the same on every redraw. */
const grain = (n: number) => {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
};

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Paints a voice as a brush stroke. Height is measured pitch and thickness is
 * measured loudness; only the bristle texture is decoration.
 */
export function drawInk(
  ctx: CanvasRenderingContext2D,
  points: PitchPoint[],
  box: Box,
  { color = INK, weight = 1, until = 1, gap = 0.03 } = {}
) {
  const thick = Math.min(24, box.h * 0.12) * weight;
  const visible = points.filter((p) => p.x <= until);
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  splitRuns(visible, gap).forEach((run, r) => {
    const line = run.map((p, i) => {
      const near = run.slice(Math.max(0, i - 2), i + 3);
      const st = near.reduce((a, q) => a + q.st, 0) / near.length;
      const amp = near.reduce((a, q) => a + q.amp, 0) / near.length;
      const y = Math.max(-RANGE, Math.min(RANGE, st)) / RANGE;
      return { x: box.x + p.x * box.w, y: box.y + box.h / 2 - y * (box.h / 2 - thick / 2 - 2), amp };
    });
    if (line.length < 3) return;
    // Lands full, lifts off thin, as a brush does.
    const width = line.map(({ amp }, i) => {
      const land = Math.min(1, 0.45 + i / 4);
      const lift = Math.min(1, 0.12 + (line.length - 1 - i) / 7);
      return thick * (0.16 + 0.84 * Math.sqrt(amp)) * land * lift;
    });
    const edge = (i: number, side: number) => {
      const [a, c] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      const len = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      const off = side * width[i] * 0.5;
      return [line[i].x - ((c.y - a.y) / len) * off, line[i].y + ((c.x - a.x) / len) * off];
    };
    // The body of the stroke, as one shape so its edge stays smooth.
    ctx.beginPath();
    line.forEach((_, i) => ctx.lineTo(...(edge(i, 0.72) as [number, number])));
    for (let i = line.length - 1; i >= 0; i--) ctx.lineTo(...(edge(i, -0.72) as [number, number]));
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = Math.max(0.8, thick * 0.07);
    ctx.stroke();
    // Loose bristles at both edges, which run dry towards the end.
    ctx.lineWidth = Math.max(0.6, thick * 0.055);
    for (let b = 0; b < BRISTLES; b++) {
      const side = (b % 2 ? 1 : -1) * (0.78 + 0.075 * Math.floor(b / 2));
      let drawing = false;
      ctx.beginPath();
      for (let i = 0; i < line.length; i++) {
        const spent = i / line.length;
        const dry = grain(b * 31 + Math.floor(i / 4) + r * 7) < 0.15 + spent * 0.6;
        if (dry) {
          drawing = false;
          continue;
        }
        ctx[drawing ? "lineTo" : "moveTo"](...(edge(i, side) as [number, number]));
        drawing = true;
      }
      ctx.stroke();
    }
  });
  ctx.restore();
}

export function drawStaff(ctx: CanvasRenderingContext2D, box: Box, color = INK) {
  ctx.save();
  ctx.globalAlpha = color === INK ? 0.09 : 0.16;
  ctx.fillStyle = color;
  for (let i = 0; i < 5; i++) ctx.fillRect(box.x, Math.round(box.y + 6 + (i * (box.h - 13)) / 4), box.w, 1);
  ctx.restore();
}

/** The finished loop as a 4:5 picture: sentence, both strokes, seal. */
export async function savePrint(opts: {
  hanzi: string;
  pinyin: string;
  you: PitchPoint[];
  model: PitchPoint[];
}) {
  await document.fonts.load('80px "Ma Shan Zheng"', "镜").catch(() => []);
  const [w, h] = [1200, 1500];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#FAFAF7";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  const size = Math.min(150, 1000 / Array.from(opts.hanzi).length);
  ctx.font = `400 ${size}px "Noto Sans SC", sans-serif`;
  ctx.fillText(opts.hanzi, w / 2, 330, 1040);
  ctx.fillStyle = "#525252";
  ctx.font = '400 34px "JetBrains Mono", monospace';
  ctx.fillText(opts.pinyin, w / 2, 420, 1040);
  const box = { x: 80, y: 540, w: w - 160, h: 520 };
  drawStaff(ctx, box);
  drawInk(ctx, opts.model, box, { color: GOLD, weight: 2 });
  drawInk(ctx, opts.you, box, { weight: 0.9 });
  ctx.translate(w - 150, h - 190);
  ctx.rotate(-0.06);
  ctx.fillStyle = "#C72E33";
  ctx.beginPath();
  ctx.roundRect(-62, -62, 124, 124, 12);
  ctx.fill();
  ctx.fillStyle = "#FAFAF7";
  ctx.textBaseline = "middle";
  ctx.font = '96px "Ma Shan Zheng", "Noto Sans SC", serif';
  ctx.fillText("镜", 0, 4);
  const link = document.createElement("a");
  link.download = "mirror.png";
  link.href = canvas.toDataURL("image/png");
  link.click();
}
