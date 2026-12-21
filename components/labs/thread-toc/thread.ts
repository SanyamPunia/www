/*
 * The thread, pure and DOM-free. `u` runs 0 to 1 along it and offsets are px
 * out from the rail. Two things move: the crest, a spring in section units,
 * and the thread, a damped string pulled toward a goal shape the crest draws.
 */

/** points along the thread, enough that a crest reads as one curve */
export const POINTS = 160;

/** how far the crest sags while it travels, at the middle of the trip */
const DIP = 0.35;
/** how deep the trough behind a moving crest goes, per segment a second of speed */
const WAKE = 0.07;
/** the most the trough can take, as a share of the lift */
const WAKE_MAX = 0.32;

/** the crest's spring, slightly under critical so a long trip overshoots a hair */
const STIFFNESS = 70;
const DAMPING = 14;

/**
 * The goal string: wave speed in thread lengths a second, pull to the goal,
 * and damping. Tension over pull is the string's smoothing length, about 15px
 * here: much longer and every curve straightens into a tent.
 */
const SPEED = 0.8;
const PULL = 900;
const DRAG = 27;

/** a fixed step keeps the string stable at any length */
const STEP = 1 / 720;

export interface Crest {
  /** where the crest's middle is, in segments: segment i sits at i + 0.5 */
  at: number;
  v: number;
  /** where the current trip started and where it ends */
  from: number;
  to: number;
}

export interface Thread {
  y: Float32Array;
  v: Float32Array;
  goal: Float32Array;
}

export function createThread(): Thread {
  return {
    y: new Float32Array(POINTS),
    v: new Float32Array(POINTS),
    goal: new Float32Array(POINTS),
  };
}

export function createCrest(index: number): Crest {
  const at = index + 0.5;
  return { at, v: 0, from: at, to: at };
}

/** 1 at u = 0, easing to 0 at |u| = 0.5 and flat beyond */
function bump(u: number): number {
  return Math.abs(u) >= 0.5 ? 0 : 0.5 + 0.5 * Math.cos(2 * Math.PI * u);
}

export function aim(crest: Crest, index: number): void {
  crest.from = crest.at;
  crest.to = index + 0.5;
}

/** a crest dragged by hand follows the hand, with no trip to sag over */
export function slide(crest: Crest, at: number): void {
  crest.from = at;
  crest.to = at;
}

/** how far through the current trip the crest is, 0 to 1 */
function progress(crest: Crest): number {
  const span = crest.to - crest.from;
  if (Math.abs(span) < 1e-6) return 1;
  return Math.min(1, Math.max(0, (crest.at - crest.from) / span));
}

/** where the thread is drawn at a point along it, in px out from the rail */
export function offsetAt(thread: Thread, u: number): number {
  const f = Math.min(POINTS - 1, Math.max(0, u * (POINTS - 1)));
  const k = Math.min(POINTS - 2, Math.floor(f));
  const t = f - k;
  return thread.y[k] * (1 - t) + thread.y[k + 1] * t;
}

/**
 * The shape the goal string is pulled toward. It lies flat apart from the
 * current section, a raised cosine one section wide. A moving crest sags, and
 * drags a trough behind it whose depth follows its speed: that pair is the
 * peak and trough of a passing wave.
 */
export function shape(
  thread: Thread,
  crest: Crest,
  segments: number,
  lift: number,
): void {
  const sag = 1 - DIP * Math.sin(Math.PI * progress(crest));
  const dir = Math.sign(crest.v);
  const trough = Math.min(WAKE_MAX, Math.abs(crest.v) * WAKE) * lift;
  for (let k = 0; k < POINTS; k++) {
    const s = (k / (POINTS - 1)) * segments;
    let y = lift * sag * bump(s - crest.at);
    y -= trough * bump((s - crest.at + dir * 0.8) / 1.1);
    thread.goal[k] = y;
  }
}

export function snap(thread: Thread, crest: Crest): void {
  crest.at = crest.to;
  crest.v = 0;
  thread.y.set(thread.goal);
  thread.v.fill(0);
}

/** advance both by `dt` seconds, in fixed steps */
export function advance(
  thread: Thread,
  crest: Crest,
  dt: number,
  length: number,
): void {
  const dx = length / (POINTS - 1);
  const tension = (SPEED * length) ** 2 / (dx * dx);
  const { y, v, goal } = thread;
  for (let t = 0; t < dt; t += STEP) {
    crest.v += (STIFFNESS * (crest.to - crest.at) - DAMPING * crest.v) * STEP;
    crest.at += crest.v * STEP;
    for (let k = 1; k < POINTS - 1; k++) {
      const a =
        tension * (y[k - 1] - 2 * y[k] + y[k + 1]) +
        PULL * (goal[k] - y[k]) -
        DRAG * v[k];
      v[k] += a * STEP;
    }
    for (let k = 1; k < POINTS - 1; k++) y[k] += v[k] * STEP;
  }
}

/** true when nothing would move a pixel */
export function settled(thread: Thread, crest: Crest): boolean {
  if (Math.abs(crest.v) > 1e-3 || Math.abs(crest.to - crest.at) > 1e-3) {
    return false;
  }
  for (let k = 0; k < POINTS; k++) {
    if (Math.abs(thread.v[k]) > 0.02) return false;
    if (Math.abs(thread.goal[k] - thread.y[k]) > 0.05) return false;
  }
  return true;
}
