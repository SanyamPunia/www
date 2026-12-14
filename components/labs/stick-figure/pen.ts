/**
 * The pen. Every line is drawn as a hand would: it starts a little before the
 * point it is aiming at, bows a little, runs a little past, and a fainter
 * second pass goes over it. The wobble comes from a seed, and the seed is
 * the boil frame, so the drawing redraws itself a few times a second the way
 * an animated sketch does, and holds still when the seed does.
 */

/** An integer hash to 0..1. `sin(x) * 43758` degenerates on small integers, see `stem-picker` */
function hash(n: number) {
  let h = Math.imul(n | 0, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const rand = (seed: number, k: number) => hash(seed * 131 + k * 7919);

/**
 * The pen's own scale. A small figure (the home page's mascot) would otherwise
 * draw sub-pixel lines and a wobble nobody can see, so the line and its wobble
 * stop shrinking at a floor while the figure keeps going.
 */
export const nib = (u: number) => Math.max(u, 0.55);

/** One bone: a heavy pass and a faint one over it */
export function line(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  seed: number,
  scale: number,
) {
  const u = nib(scale);
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  for (let pass = 0; pass < 2; pass++) {
    const s = seed + pass * 17;
    const j = (k: number) => rand(s, k) - 0.5;
    const back = rand(s, 1) * 1.4 * u;
    const over = rand(s, 2) * 1.8 * u;
    const sx = ax - ux * back + nx * j(3) * 1.1 * u;
    const sy = ay - uy * back + ny * j(3) * 1.1 * u;
    const ex = bx + ux * over + nx * j(4) * 1.1 * u;
    const ey = by + uy * over + ny * j(4) * 1.1 * u;
    const bow = j(5) * len * (pass ? 0.07 : 0.045);
    ctx.lineWidth = (pass ? 1 : 2.3) * u;
    ctx.globalAlpha = pass ? 0.4 : 1;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(
      (sx + ex) / 2 + nx * bow,
      (sy + ey) / 2 + ny * bow,
      ex,
      ey,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * A limb or the body: one stroke through a run of points sampled off a smooth
 * curve, so it bends along its length rather than at a joint. The wobble is
 * an offset along each point's normal that eases from one end to the other,
 * with a bow in the middle, and the ends overshoot a little as a pen does.
 */
export function curve(
  ctx: CanvasRenderingContext2D,
  pts: readonly [number, number][],
  seed: number,
  scale: number,
) {
  const u = nib(scale);
  const n = pts.length;
  if (n < 2) return;
  let len = 0;
  for (let i = 1; i < n; i++)
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  for (let pass = 0; pass < 2; pass++) {
    const s = seed + pass * 17;
    const j = (k: number) => rand(s, k) - 0.5;
    const a0 = j(3) * 1.1 * u;
    const a1 = j(4) * 1.1 * u;
    const bow = j(5) * Math.min(len, 60 * u) * (pass ? 0.06 : 0.035);
    const out: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const p = pts[Math.max(0, i - 1)];
      const q = pts[Math.min(n - 1, i + 1)];
      const tl = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const nx = -(q[1] - p[1]) / tl;
      const ny = (q[0] - p[0]) / tl;
      const t = i / (n - 1);
      const off = a0 * (1 - t) + a1 * t + bow * Math.sin(Math.PI * t);
      out.push([pts[i][0] + nx * off, pts[i][1] + ny * off]);
    }
    // a little before the start and past the end, along the stroke's own direction
    const ext = (from: number, to: number, by: number) => {
      const dx = out[from][0] - out[to][0];
      const dy = out[from][1] - out[to][1];
      const d = Math.hypot(dx, dy) || 1;
      out[from] = [out[from][0] + (dx / d) * by, out[from][1] + (dy / d) * by];
    };
    ext(0, 1, rand(s, 1) * 1.4 * u);
    ext(n - 1, n - 2, rand(s, 2) * 1.8 * u);
    ctx.lineWidth = (pass ? 1 : 2.3) * u;
    ctx.globalAlpha = pass ? 0.4 : 1;
    ctx.beginPath();
    ctx.moveTo(out[0][0], out[0][1]);
    for (let i = 1; i < n - 1; i++)
      ctx.quadraticCurveTo(
        out[i][0],
        out[i][1],
        (out[i][0] + out[i + 1][0]) / 2,
        (out[i][1] + out[i + 1][1]) / 2,
      );
    ctx.lineTo(out[n - 1][0], out[n - 1][1]);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/**
 * A limb as one curve from its root to its end, pulled toward the joint
 * between them. The joint is a control point rather than a corner, so a
 * straight limb is a straight line and a folded one is a smooth hook. The
 * control is pushed a little past the joint, so the curve comes near it.
 */
export function limb(
  ax: number,
  ay: number,
  jx: number,
  jy: number,
  bx: number,
  by: number,
  steps = 14,
) {
  const cx = jx + (jx - (ax + bx) / 2) * 0.35;
  const cy = jy + (jy - (ay + by) / 2) * 0.35;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const m = 1 - t;
    pts.push([
      m * m * ax + 2 * m * t * cx + t * t * bx,
      m * m * ay + 2 * m * t * cy + t * t * by,
    ]);
  }
  return pts;
}

/**
 * The head: one stroke that goes round a little more than once and does not
 * land on its own start, which is what a circle drawn freehand does.
 */
export function circle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  seed: number,
  scale: number,
  /** how much of the stroke to draw, for a head being drawn in */
  part = 1,
) {
  const u = nib(scale);
  const start = rand(seed, 1) * Math.PI * 2;
  const phase = rand(seed, 2) * Math.PI * 2;
  const steps = 36;
  const sweep = Math.PI * 2 * 1.1;
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start + t * sweep;
    const rr = r * (1 + 0.045 * Math.sin(a * 2 + phase)) + (t - 0.5) * 1.6 * u;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  ctx.lineWidth = 2.3 * u;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (part <= 0) return;
  const last = Math.max(2, Math.ceil(pts.length * part));
  for (let i = 1; i < last - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2;
    const my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  ctx.stroke();
}
