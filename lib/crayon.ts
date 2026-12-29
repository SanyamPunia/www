/*
 * Geometry for the home page's crayon cut-out pieces,
 * `components/home/crayon-garden.tsx`.
 *
 * Every shape is wonky by design, and the wobble comes from a seeded generator
 * rather than `Math.random`, so the server and the client draw the same path
 * and hydration does not mismatch.
 */

export type Rng = () => number;

/** mulberry32: small, fast, and deterministic per seed */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Point = readonly [number, number];

const round = (n: number) => Math.round(n * 10) / 10;

/** Catmull-Rom through the points, as cubic beziers, closed or open */
function smooth(points: readonly Point[], closed: boolean): string {
  const n = points.length;
  const at = (i: number): Point =>
    closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))];

  let d = `M${round(points[0][0])} ${round(points[0][1])}`;
  const last = closed ? n : n - 1;

  for (let i = 0; i < last; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${round(c1x)} ${round(c1y)} ${round(c2x)} ${round(c2y)} ${round(p2[0])} ${round(p2[1])}`;
  }

  return closed ? `${d}Z` : d;
}

/** A lumpy ellipse. `jitter` is the share of the radius each point may stray. */
export function blob(
  rng: Rng,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  jitter = 0.07,
  count = 13,
): string {
  const points: Point[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    const k = 1 + (rng() - 0.5) * 2 * jitter;
    points.push([cx + Math.cos(angle) * rx * k, cy + Math.sin(angle) * ry * k]);
  }
  return smooth(points, true);
}

/**
 * A pointed leaf or petal from (x, y) out along `angle`, widest just past the
 * middle. Both edges wobble on their own, so no two come out symmetric.
 */
export function petal(
  rng: Rng,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
): string {
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const steps = 6;
  const left: Point[] = [];
  const right: Point[] = [];

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const along = t * length;
    const half = Math.sin(Math.PI * t ** 0.8) * (width / 2);
    const l = half * (1 + (rng() - 0.5) * 0.35);
    const r = half * (1 + (rng() - 0.5) * 0.35);
    left.push([x + ux * along - uy * l, y + uy * along + ux * l]);
    right.push([x + ux * along + uy * r, y + uy * along - ux * r]);
  }

  const tip: Point = [x + ux * length, y + uy * length];
  return smooth([[x, y], ...left, tip, ...right.reverse()], true);
}

/**
 * A thick wobbly band through the points, drawn as a filled outline rather
 * than a stroke, because the style has no thin lines and a stroke cannot vary
 * its width.
 */
export function band(rng: Rng, spine: readonly Point[], width: number): string {
  const left: Point[] = [];
  const right: Point[] = [];

  spine.forEach((p, i) => {
    const next = spine[Math.min(i + 1, spine.length - 1)];
    const prev = spine[Math.max(i - 1, 0)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const half = (width / 2) * (1 + (rng() - 0.5) * 0.3);
    left.push([p[0] + nx * half, p[1] + ny * half]);
    right.push([p[0] - nx * half, p[1] - ny * half]);
  });

  return smooth([...left, ...right.reverse()], true);
}

export interface Tick {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Short loose marks scattered inside an ellipse, all leaning near one angle so
 * they follow the form instead of reading as noise.
 */
export function ticks(
  rng: Rng,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count: number,
  angle: number,
  length: number,
): Tick[] {
  const out: Tick[] = [];
  while (out.length < count) {
    const x = (rng() * 2 - 1) * rx;
    const y = (rng() * 2 - 1) * ry;
    if ((x / rx) ** 2 + (y / ry) ** 2 > 0.8) continue;
    const a = angle + (rng() - 0.5) * 0.35;
    const half = (length * (0.6 + rng() * 0.6)) / 2;
    out.push({
      x1: round(cx + x - Math.cos(a) * half),
      y1: round(cy + y - Math.sin(a) * half),
      x2: round(cx + x + Math.cos(a) * half),
      y2: round(cy + y + Math.sin(a) * half),
    });
  }
  return out;
}
