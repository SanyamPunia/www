import { cubicBezier } from "../core/easing";

/**
 * The motion of one confetti pixel, as three keyframes: out fast, then a
 * short fall as it fades, so the pixels read as thrown rather than expanding
 * on a ring.
 */
export const EASE = cubicBezier(0.2, 0.7, 0.4, 1);
/** Offset of the middle keyframe. */
export const SPLIT = 0.55;
/** The first keyframe sits 1px up and left, so a small pixel starts centred on the pointer. */
export const START = -1;

export interface Pose {
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/**
 * Pose at `elapsed` ms, written into `out`, or null once the pixel has
 * finished. It fills a caller's object, because it runs for every pixel on
 * every frame and a new object each time is garbage the page has to collect.
 */
export function pose(
  dx: number,
  dy: number,
  fall: number,
  duration: number,
  elapsed: number,
  out: Pose,
): Pose | null {
  if (elapsed >= duration) return null;
  const t = EASE(Math.max(elapsed, 0) / duration);
  // `a` is the first half, up to the middle keyframe.
  const a = t <= SPLIT;
  const k = a ? t / SPLIT : (t - SPLIT) / (1 - SPLIT);
  out.x = lerp(a ? START : dx * 0.75, a ? dx * 0.75 : dx, k);
  out.y = lerp(a ? START : dy * 0.65, a ? dy * 0.65 : dy + fall, k);
  out.scale = a ? 1 : lerp(1, 0.3, k);
  out.opacity = a ? lerp(0.95, 0.85, k) : lerp(0.85, 0, k);
  return out;
}
