import { CHECK_LENGTH, DASHES } from "./print";

/*
 * The sheet as a function of time. `frame(t)` gives every moving value at `t`
 * seconds into the sequence, and nothing else holds state, so a reset is the
 * same timeline run backwards and a touch during a reset runs it forwards
 * again from wherever it is.
 *
 * The beats are the real sheet's, measured frame by frame off a 30fps screen
 * recording: a read of about a third of a second, ridges shrinking to dots
 * inside a ring, a gap that travels three quarters of the way round, and a
 * check drawn while the ring turns blue. They overlap here where the sheet
 * waits, so one beat hands to the next with nothing standing still: the ring
 * grows while the ridges shrink, the gap it leaves is the spinner's, and the
 * check starts as the gap closes.
 */

/** the read: each ridge turns red over `SCAN`, starting within `SCAN_SPREAD` */
const SCAN_SPREAD = 0.22;
const SCAN = 0.18;
/** the print is held red until the shrink, each ridge to a dot */
const SHRINK_AT = 0.5;
const SHRINK_SPREAD = 0.1;
const SHRINK = 0.18;
/** the ring grows round both sides from twelve o'clock as the ridges go */
const GROW_AT = 0.48;
const GROW = 0.32;
/** the gap left at six o'clock travels 270 degrees, to three o'clock */
const SPIN_AT = 0.64;
const SPIN = 1.0;
/** then closes as it slows, while the ring turns and the check draws */
const CLOSE_AT = 1.52;
const CLOSE = 0.16;
const TURN_AT = 1.54;
const TURN = 0.2;
const CHECK_AT = 1.58;
const CHECK = 0.24;

export const END = CHECK_AT + CHECK;
/** where the sheet says Done, both ways */
export const DONE_AT = CHECK_AT;

/** degrees of ring the gap takes while it spins */
const GAP = 16;
const GAP_FROM = 90;
const GAP_TRAVEL = 270;

/**
 * How much faster than forwards a reset runs, per stretch of the timeline. A
 * reset is a step back rather than the event itself, so it is quicker
 * throughout, and quickest through the spin and the held read, where it would
 * otherwise rewind time spent waiting.
 */
export function rewind(t: number): number {
  if (t > SPIN_AT + 0.1 && t < CLOSE_AT) return 3.2;
  if (t > SCAN_SPREAD + SCAN && t < SHRINK_AT) return 3.2;
  return 1.8;
}

export interface Frame {
  /** opacity of the resting print, as a share of its resting opacity */
  rest: number;
  /** per ridge: where its red starts along it and how much is shown */
  ridges: { from: number; span: number }[];
  ring: { opacity: number; gap: number; at: number };
  /** 0 is all red, 1 all blue */
  blue: number;
  check: number;
}

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
/** sine in and out, so the spin starts and ends without a jolt */
const easeSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

/** a seeded spread per ridge, the same every run */
const ORDER = DASHES.map((_, i) => {
  const a = Math.sin(i * 12.9898) * 43758.5453;
  const b = Math.sin(i * 78.233) * 12345.6789;
  return { scan: a - Math.floor(a), shrink: b - Math.floor(b) };
});

export function frame(t: number): Frame {
  const ridges = DASHES.map((dash, i) => {
    const o = ORDER[i];
    const scan = easeOut(clamp01((t - o.scan * SCAN_SPREAD) / SCAN));
    const shrink = easeInOut(
      clamp01((t - SHRINK_AT - o.shrink * SHRINK_SPREAD) / SHRINK),
    );
    // read in from one end, then pulled in to its middle
    if (shrink > 0) {
      const span = dash.length * (1 - shrink);
      return { from: (dash.length - span) / 2, span };
    }
    return { from: 0, span: scan * dash.length };
  });

  const grow = easeOut(clamp01((t - GROW_AT) / GROW));
  const close = easeOut(clamp01((t - CLOSE_AT) / CLOSE));
  // while it grows the gap is everything not yet drawn, and once grown it is
  // the spinner's own, so the two are one gap
  const gap = (360 - (360 - GAP) * grow) * (1 - close);
  const at = GAP_FROM + GAP_TRAVEL * easeSine(clamp01((t - SPIN_AT) / SPIN));

  return {
    rest: 1 - clamp01((t - SHRINK_AT) / 0.06),
    ridges,
    ring: { opacity: grow > 0 ? 1 : 0, gap, at },
    blue: easeOut(clamp01((t - TURN_AT) / TURN)),
    check: easeInOut(clamp01((t - CHECK_AT) / CHECK)) * CHECK_LENGTH,
  };
}
