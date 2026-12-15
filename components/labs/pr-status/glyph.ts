/**
 * One pull request glyph, drawn in each state from the same parts: three
 * nodes, a stem, a branch, an arrowhead and a cross. Every state gives every
 * part a value, so a change of state is one tween of numbers and the glyph
 * morphs rather than swapping. The viewBox is 16 by 16.
 *
 * A part a state does not use still has a place in it: collapsed onto the
 * point it grows out of, with `on` at 0. The paint thins its stroke with
 * `on`, so a collapsed part is nothing at all. A zero-length line with round
 * caps is otherwise a dot.
 */

export type State = "draft" | "open" | "closed" | "merged";

type P = readonly [number, number];

export interface Glyph {
  a: P;
  b: P;
  c: P;
  /** a cubic from node c. its first point is re-projected onto c's edge as it paints */
  branch: readonly [P, P, P, P];
  /** dotted, as a draft is, from 0 to 1 */
  dots: number;
  /** a chevron, three points */
  arrow: readonly [P, P, P];
  arrowOn: number;
  /** two strokes, four points */
  cross: readonly [P, P, P, P];
  crossOn: number;
}

/** the node radius in every state */
export const R = 1.75;
export const LINE = 1.5;
/** a dot every 2.4 units along a draft's branch */
export const DOTS = "0.01 2.4";

const at = (x: number, y: number): P => [x, y];
const three = (x: number, y: number) => [at(x, y), at(x, y), at(x, y)] as const;
const four = (x: number, y: number) =>
  [at(x, y), at(x, y), at(x, y), at(x, y)] as const;

const X = four(12, 3.75);

export const GLYPHS: Record<State, Glyph> = {
  draft: {
    a: at(4, 3.5),
    b: at(4, 12.5),
    c: at(12, 12.5),
    branch: [at(12, 10.75), at(12, 8.5), at(12, 6), at(12, 3)],
    dots: 1,
    arrow: three(12, 3),
    arrowOn: 0,
    cross: X,
    crossOn: 0,
  },
  open: {
    a: at(4, 3.5),
    b: at(4, 12.5),
    c: at(12, 12.5),
    branch: [at(12, 10.75), at(12, 7), at(12, 4), at(8.5, 4)],
    dots: 0,
    arrow: [at(10, 2.5), at(8.5, 4), at(10, 5.5)],
    arrowOn: 1,
    cross: X,
    crossOn: 0,
  },
  closed: {
    a: at(4, 3.5),
    b: at(4, 12.5),
    c: at(12, 12.5),
    branch: [at(12, 10.75), at(12, 9.75), at(12, 8.75), at(12, 7.75)],
    dots: 0,
    arrow: three(12, 7.75),
    arrowOn: 0,
    cross: [at(10.5, 2.25), at(13.5, 5.25), at(13.5, 2.25), at(10.5, 5.25)],
    crossOn: 1,
  },
  merged: {
    a: at(4, 3.5),
    b: at(4, 12.5),
    c: at(11, 9),
    branch: [at(9.25, 9), at(6.25, 9), at(4, 7.75), at(4, 5.25)],
    dots: 0,
    arrow: three(4, 5.25),
    arrowOn: 0,
    cross: X,
    crossOn: 0,
  },
};

const mix = (p: number, q: number, t: number) => p + (q - p) * t;
const mixP = (p: P, q: P, t: number): P => [
  mix(p[0], q[0], t),
  mix(p[1], q[1], t),
];

/** the glyph `t` of the way from `g` to `h` */
export function lerp(g: Glyph, h: Glyph, t: number): Glyph {
  return {
    a: mixP(g.a, h.a, t),
    b: mixP(g.b, h.b, t),
    c: mixP(g.c, h.c, t),
    branch: [
      mixP(g.branch[0], h.branch[0], t),
      mixP(g.branch[1], h.branch[1], t),
      mixP(g.branch[2], h.branch[2], t),
      mixP(g.branch[3], h.branch[3], t),
    ],
    dots: mix(g.dots, h.dots, t),
    arrow: [
      mixP(g.arrow[0], h.arrow[0], t),
      mixP(g.arrow[1], h.arrow[1], t),
      mixP(g.arrow[2], h.arrow[2], t),
    ],
    arrowOn: mix(g.arrowOn, h.arrowOn, t),
    cross: [
      mixP(g.cross[0], h.cross[0], t),
      mixP(g.cross[1], h.cross[1], t),
      mixP(g.cross[2], h.cross[2], t),
      mixP(g.cross[3], h.cross[3], t),
    ],
    crossOn: mix(g.crossOn, h.crossOn, t),
  };
}

const f = (n: number) => Math.round(n * 1000) / 1000;
const pt = (p: P) => `${f(p[0])} ${f(p[1])}`;

/** the stem runs between the two left nodes, edge to edge */
export function stemPath(g: Glyph) {
  return `M${pt([g.a[0], g.a[1] + R])} L${pt([g.b[0], g.b[1] - R])}`;
}

/**
 * The branch, with its start pushed onto node c's edge. Its start and c both
 * move in a tween, and in a straight line the start would cut inside the
 * node partway, since its offset from c turns from up to left.
 */
export function branchPath(g: Glyph) {
  const [s, c1, c2, e] = g.branch;
  const dx = s[0] - g.c[0];
  const dy = s[1] - g.c[1];
  const d = Math.hypot(dx, dy) || 1;
  const start: P = [g.c[0] + (dx / d) * R, g.c[1] + (dy / d) * R];
  return `M${pt(start)} C${pt(c1)} ${pt(c2)} ${pt(e)}`;
}

export function arrowPath(g: Glyph) {
  const [p, q, r] = g.arrow;
  return `M${pt(p)} L${pt(q)} L${pt(r)}`;
}

export function crossPath(g: Glyph) {
  const [p, q, r, s] = g.cross;
  return `M${pt(p)} L${pt(q)} M${pt(r)} L${pt(s)}`;
}
