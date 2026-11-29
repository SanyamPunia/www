/*
 * The print, its ring and its check, in a 100 by 100 box. The print is drawn
 * here rather than traced: nested loops round a core, open at the bottom and
 * clipped to the ring, each broken into dashes at seeded places, after the
 * round glyph a phone shows on a purchase sheet. Lengths are worked out as the
 * paths are built, so nothing measures the DOM.
 */

export const SIZE = 100;
export const STROKE = 1.8;
export const RING = { cx: 50, cy: 50, r: 46 } as const;

/** the core's middle and the gap from one ridge to the next */
const CORE = { x: 54, y: 50 };
const FIRST = 6;
const SPACING = 5;
/** ridges stop this far inside the ring, so none touches it */
const INSET = 1.2;
/** print units between samples along a ridge */
const STEP = 0.8;
/** print units of ridge to each break, and the length of a break */
const PER_BREAK = 24;
const BREAK = 2.4;

export interface Dash {
  d: string;
  length: number;
}

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * How far a leg drifts left per unit it falls, squared, so the loops sweep to
 * one side below the core the way a loop print does, and how much taller than
 * wide the top of each loop is.
 */
const BEND = 0.006;
const TALL = 1.12;

/** one ridge: an arch over the core, then two legs that sweep down and left */
function ridge(r: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  const bottom = CORE.y + SIZE;
  const leg = (side: number, y: number) => ({
    x: CORE.x + side * r - BEND * (y - CORE.y) ** 2,
    y,
  });
  for (let y = bottom; y > CORE.y; y -= STEP) pts.push(leg(-1, y));
  const n = Math.max(8, Math.ceil((Math.PI * r * TALL) / STEP));
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (Math.PI * i) / n;
    pts.push({
      x: CORE.x + r * Math.cos(a),
      y: CORE.y + r * TALL * Math.sin(a),
    });
  }
  for (let y = CORE.y + STEP; y < bottom; y += STEP) pts.push(leg(1, y));
  return pts;
}

function inside(p: { x: number; y: number }): boolean {
  return Math.hypot(p.x - RING.cx, p.y - RING.cy) <= RING.r - INSET;
}

/** the runs of a ridge that sit inside the ring */
function clip(pts: { x: number; y: number }[]) {
  const runs: { x: number; y: number }[][] = [];
  let run: { x: number; y: number }[] = [];
  for (const p of pts) {
    if (inside(p)) run.push(p);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs.filter((r) => r.length > 2);
}

function toDash(pts: { x: number; y: number }[]): Dash {
  let length = 0;
  let d = `M${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length; i++) {
    length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    d += `L${pts[i].x.toFixed(2)} ${pts[i].y.toFixed(2)}`;
  }
  return { d, length };
}

function build(): Dash[] {
  const random = seeded(7);
  const dashes: Dash[] = [];
  for (let r = FIRST; r < RING.r; r += SPACING) {
    for (const run of clip(ridge(r))) {
      // arc length at each sample, so breaks are placed by distance
      const at = [0];
      for (let i = 1; i < run.length; i++)
        at.push(
          at[i - 1] +
            Math.hypot(run[i].x - run[i - 1].x, run[i].y - run[i - 1].y),
        );
      const total = at[at.length - 1];
      const breaks = Math.floor(total / PER_BREAK);
      const cuts: number[] = [];
      for (let b = 0; b < breaks; b++) {
        // spread evenly, then nudged, so no two breaks bunch up
        const base = (total * (b + 1)) / (breaks + 1);
        cuts.push(base + (random() - 0.5) * (total / (breaks + 1)) * 0.6);
      }
      let start = 0;
      for (const c of [...cuts, total + BREAK]) {
        const piece = run.filter(
          (_, i) => at[i] >= start && at[i] <= c - BREAK / 2,
        );
        if (piece.length > 1) dashes.push(toDash(piece));
        start = c + BREAK / 2;
      }
    }
  }
  return dashes;
}

export const DASHES: readonly Dash[] = build();

/** the ring as a path starting at three o'clock and running clockwise */
export const RING_PATH = `M${RING.cx + RING.r} ${RING.cy}A${RING.r} ${RING.r} 0 1 1 ${RING.cx - RING.r} ${RING.cy}A${RING.r} ${RING.r} 0 1 1 ${RING.cx + RING.r} ${RING.cy}`;

/** the check, short stroke first, sized and placed as in the reference */
const CHECK_POINTS = [
  { x: 33, y: 52 },
  { x: 45, y: 64 },
  { x: 68, y: 38 },
];
export const CHECK_PATH = `M${CHECK_POINTS[0].x} ${CHECK_POINTS[0].y}L${CHECK_POINTS[1].x} ${CHECK_POINTS[1].y}L${CHECK_POINTS[2].x} ${CHECK_POINTS[2].y}`;
export const CHECK_LENGTH =
  Math.hypot(
    CHECK_POINTS[1].x - CHECK_POINTS[0].x,
    CHECK_POINTS[1].y - CHECK_POINTS[0].y,
  ) +
  Math.hypot(
    CHECK_POINTS[2].x - CHECK_POINTS[1].x,
    CHECK_POINTS[2].y - CHECK_POINTS[1].y,
  );
