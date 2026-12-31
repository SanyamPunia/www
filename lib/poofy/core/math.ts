import type { Rect } from "./types";

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
export const lerp = (a: number, b: number, k: number): number =>
  a + (b - a) * k;

/** A box that grows to hold every point and circle added to it. */
export function createBox(): {
  add(x: number, y: number, r?: number): void;
  reset(): void;
  rect(): Rect;
} {
  let x0 = 0;
  let y0 = 0;
  let x1 = 0;
  let y1 = 0;
  let empty = true;
  // One object per box. The scheduler reads it before the next draw.
  const out: Rect = { x: 0, y: 0, width: 0, height: 0 };
  return {
    add(x, y, r = 0) {
      if (empty) {
        x0 = x - r;
        y0 = y - r;
        x1 = x + r;
        y1 = y + r;
        empty = false;
        return;
      }
      x0 = Math.min(x0, x - r);
      y0 = Math.min(y0, y - r);
      x1 = Math.max(x1, x + r);
      y1 = Math.max(y1, y + r);
    },
    reset() {
      empty = true;
    },
    rect() {
      out.x = empty ? 0 : x0;
      out.y = empty ? 0 : y0;
      out.width = empty ? 0 : x1 - x0;
      out.height = empty ? 0 : y1 - y0;
      return out;
    },
  };
}
