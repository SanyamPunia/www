/**
 * The dither for the pill's glow and its ripple. Every colour on the stage is one of a
 * few flat stops, and an 8x8 Bayer threshold picks between two of them per
 * cell, so nothing is blended in alpha: a soft edge is stops stepping, and a
 * change of hue is cells flipping. Pure and DOM-free.
 */

export type RGB = readonly [number, number, number];

/** the 8x8 Bayer matrix as thresholds in (0, 1), built from the 2x2 one */
const BAYER = (() => {
  const m = new Float32Array(64);
  const two = (x: number, y: number) => ((x ^ y) & 1) * 2 + (y & 1);
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      let v = 0;
      for (let k = 0; k < 3; k++)
        v += two((x >> k) & 1, (y >> k) & 1) * 4 ** (2 - k);
      m[y * 8 + x] = (v + 0.5) / 64;
    }
  return m;
})();

/** the threshold of a cell. cells are counted on the screen, so the pattern holds still */
export const bayer = (i: number, j: number) => BAYER[(j & 7) * 8 + (i & 7)];

const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/**
 * A glow's stops, from the ground up toward the hue. Stop 0 is the ground and
 * is never painted.
 */
export function ramp(hue: RGB, ground: RGB): RGB[] {
  return [
    ground,
    mix(ground, hue, 0.16),
    mix(ground, hue, 0.36),
    mix(ground, hue, 0.62),
  ];
}

export interface Pill {
  /** centre and half size, in stage px */
  cx: number;
  cy: number;
  hw: number;
  hh: number;
}

/** signed distance from a point to the pill, a rounded rect with fully round ends */
export function pillDistance(p: Pill, x: number, y: number) {
  const r = p.hh;
  const qx = Math.abs(x - p.cx) - (p.hw - r);
  const qy = Math.abs(y - p.cy) - (p.hh - r);
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

export interface Wave {
  /** where the click landed, in stage px */
  x: number;
  y: number;
  /** how far the front has run, in stage px */
  r: number;
  /** 0 as it starts and 1 once it has run off the stage */
  t: number;
  /** where this wave reads the noise from, new on each click */
  seed: number;
}

/** how wide the dithered band at the front is (px) */
const BAND = 14;
/** the ring the front carries, its width (px) and how much light it adds */
const RING = 10;
const RING_LIGHT = 0.42;

/** how far the noise pushes a cell's arrival either way (px), and its grain (px) */
export const ROUGH = 34;
const ROUGH_SCALE = 22;

/** a hash of a lattice point to 0..1 */
function hash(x: number, y: number, seed: number) {
  let h =
    Math.imul(x | 0, 0x27d4eb2d) ^
    Math.imul(y | 0, 0x165667b1) ^
    Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** smooth value noise, -1..1 */
function noise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

/**
 * When the front reaches a cell, as a distance. Its distance from the click,
 * pushed either way by smooth noise, so the new hue spreads in uneven patches
 * rather than as a circle, and dithered at the edge. The threshold comes from
 * a shifted place in the matrix, so it does not line up with the one that
 * picks the cell's level.
 */
function arrival(w: Wave, x: number, y: number, i: number, j: number) {
  return (
    Math.hypot(x - w.x, y - w.y) +
    noise(x / ROUGH_SCALE, y / ROUGH_SCALE, w.seed) * ROUGH -
    (bayer(i + 3, j + 5) - 0.5) * BAND
  );
}

/** whether a cell is past the front, so in the new hue */
export function past(w: Wave, x: number, y: number, i: number, j: number) {
  return arrival(w, x, y, i, j) < w.r;
}

/** the light the front adds to a cell as it arrives, fading as the wave runs out */
export function ringLight(w: Wave, x: number, y: number, i: number, j: number) {
  const s = w.r - arrival(w, x, y, i, j);
  if (s <= 0 || s >= RING) return 0;
  return (1 - w.t) ** 2 * (1 - s / RING) * RING_LIGHT;
}

/**
 * Paint the glow into `img`, one pixel per cell. The light falls off from
 * the pill's edge, and runs on under the pill, which covers it: a cell is
 * one value from its centre, and a glow cut off at the edge left dark
 * notches at the round ends.
 */
export function paintGlow(
  img: ImageData,
  cell: number,
  pill: Pill,
  wave: Wave,
  from: RGB[],
  to: RGB[],
  strength: number,
  fall: number,
) {
  const { width, height, data } = img;
  for (let j = 0; j < height; j++) {
    const y = (j + 0.5) * cell;
    for (let i = 0; i < width; i++) {
      const x = (i + 0.5) * cell;
      const d = Math.max(pillDistance(pill, x, y), 0);
      const light = Math.min(
        1,
        strength * Math.exp(-d / fall) + ringLight(wave, x, y, i, j),
      );
      const level = light * 3;
      const lo = Math.floor(level);
      const stop = level - lo > bayer(i, j) ? lo + 1 : lo;
      const o = (j * width + i) * 4;
      if (stop === 0) {
        data[o + 3] = 0;
        continue;
      }
      const c = (past(wave, x, y, i, j) ? to : from)[Math.min(stop, 3)];
      data[o] = c[0];
      data[o + 1] = c[1];
      data[o + 2] = c[2];
      data[o + 3] = 255;
    }
  }
}
