import type { Effect } from "../core/types";
import { type Pose, pose } from "./confetti-motion";

export interface ConfettiOptions {
  count: number;
  /** CSS colors, used in turn. `var(--x)` and `currentColor` work. */
  colors: readonly string[];
  /** Pixel sizes in CSS px, used in turn. */
  sizes: readonly number[];
  minDistance: number;
  maxDistance: number;
  /** Life of the first pixel in ms. */
  duration: number;
  /** Extra ms of life for each later pixel. */
  stagger: number;
  /** How far a pixel drops at the end, in CSS px. */
  fall: number;
  /** Random turn added to each pixel's even angle, in radians. */
  jitter: number;
}

/** Reused by every pixel of every burst. `draw` runs one burst at a time. */
const at: Pose = { x: 0, y: 0, scale: 1, opacity: 1 };

interface Pixel {
  dx: number;
  dy: number;
  size: number;
  color: string;
  duration: number;
}

// Typed directly, not through defineEffect: the build then has no shared
// chunk for an identity function, which bundlers warn about.
export const confetti: Effect<ConfettiOptions> = {
  name: "confetti",
  kind: "burst",
  defaults: {
    count: 8,
    colors: ["#ec8fb0", "#efb45c", "#74c2a1", "#a596d8", "#82b5e0"],
    sizes: [2, 3, 3],
    minDistance: 18,
    maxDistance: 36,
    duration: 420,
    stagger: 12,
    fall: 8,
    jitter: 0.3,
  },
  cost: (o) => o.count,
  create(point, o, env) {
    const colors = (o.colors.length > 0 ? o.colors : ["currentColor"]).map(
      env.color,
    );
    const sizes = o.sizes.length > 0 ? o.sizes : [3];
    const pixels: Pixel[] = [];
    let largest = 0;
    for (let i = 0; i < o.count; i++) {
      const angle =
        (i / o.count) * Math.PI * 2 + (env.random() - 0.5) * o.jitter;
      const distance =
        o.minDistance + env.random() * (o.maxDistance - o.minDistance);
      const size = sizes[i % sizes.length] ?? 3;
      largest = Math.max(largest, size);
      pixels.push({
        dx: Math.cos(angle) * distance,
        dy: Math.sin(angle) * distance,
        size,
        // `colors` is never empty, so the index is always in range.
        color: colors[i % colors.length] as string,
        duration: o.duration + i * o.stagger,
      });
    }

    // Either distance can be the larger one, so the box holds both.
    const reach = Math.max(o.minDistance, o.maxDistance) + largest + 2;
    const box = {
      x: point.x - reach,
      y: point.y - reach,
      width: reach * 2,
      height: reach * 2 + o.fall,
    };
    const life = o.duration + Math.max(o.count - 1, 0) * o.stagger;
    let elapsed = 0;

    return {
      step(dt) {
        elapsed += dt;
        return elapsed < life;
      },
      draw(g) {
        for (const p of pixels) {
          if (!pose(p.dx, p.dy, o.fall, p.duration, elapsed, at)) continue;
          // The DOM version scales each pixel about its own centre.
          const side = p.size * at.scale;
          const inset = (p.size - side) / 2;
          g.globalAlpha = at.opacity;
          g.fillStyle = p.color;
          g.fillRect(
            point.x + at.x + inset,
            point.y + at.y + inset,
            side,
            side,
          );
        }
      },
      bounds: () => box,
    };
  },
};
