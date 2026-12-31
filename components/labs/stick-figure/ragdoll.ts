/**
 * The figure, pure and DOM-free. Eleven points joined by ten bones, integrated
 * with Verlet at a fixed step.
 *
 * Two things move a point:
 *
 * - **the pose**, a damped spring toward where a standing figure would put that
 *   point this frame. The pose is rebuilt every frame from where the hand is,
 *   so a hovering pointer turns the head, leans the spine and lets the nearest
 *   hand or foot reach for it, and the spring is what makes that soft,
 * - **gravity**, scaled by how far the pose has let go. A grabbed figure lets go
 *   of its pose entirely, so the rest of it falls and hangs off the bones.
 *
 * One number, `w` in `step`, is the share of the pose. It is 1 standing, 0 held
 * or falling, and climbs back on a time constant once a dropped figure lands,
 * which is the figure getting up.
 *
 * Lengths are design units, multiplied by `u`, the stage's scale.
 */

export const HEAD = 0;
export const NECK = 1;
export const PELVIS = 2;
export const ELBOW_L = 3;
export const HAND_L = 4;
export const ELBOW_R = 5;
export const HAND_R = 6;
export const KNEE_L = 7;
export const FOOT_L = 8;
export const KNEE_R = 9;
export const FOOT_R = 10;
const N = 11;

export const HEAD_R = 15;
const LEN = { head: 21, spine: 56, upper: 30, fore: 29, thigh: 35, shin: 35 };
/** how tall the figure stands, foot to crown, for the stage to fit it */
export const HEIGHT = LEN.thigh + LEN.shin + LEN.spine + LEN.head + HEAD_R;

/** [a, b, rest length in units] */
export const BONES: readonly [number, number, number][] = [
  [HEAD, NECK, LEN.head],
  [NECK, PELVIS, LEN.spine],
  [NECK, ELBOW_L, LEN.upper],
  [ELBOW_L, HAND_L, LEN.fore],
  [NECK, ELBOW_R, LEN.upper],
  [ELBOW_R, HAND_R, LEN.fore],
  [PELVIS, KNEE_L, LEN.thigh],
  [KNEE_L, FOOT_L, LEN.shin],
  [PELVIS, KNEE_R, LEN.thigh],
  [KNEE_R, FOOT_R, LEN.shin],
];

/** [root, joint, end] for each arm and leg, which the pen draws as one curve */
export const LIMBS: readonly [number, number, number][] = [
  [NECK, ELBOW_L, HAND_L],
  [NECK, ELBOW_R, HAND_R],
  [PELVIS, KNEE_L, FOOT_L],
  [PELVIS, KNEE_R, FOOT_R],
];

/**
 * Soft ties across a joint, at their standing length. Without them a hanging
 * figure folds flat on every bone, which reads as a string of beads rather
 * than a body. Weak enough that a limb still swings.
 */
const BEND: readonly [number, number, number][] = [
  [HEAD, PELVIS, 0.35],
  [NECK, HAND_L, 0.03],
  [NECK, HAND_R, 0.03],
  [PELVIS, FOOT_L, 0.04],
  [PELVIS, FOOT_R, 0.04],
  [KNEE_L, KNEE_R, 0.02],
];

/** the fixed step (s): four a frame at 60Hz, well inside the springs' limit */
export const DT = 1 / 240;
/** the pose spring (1/s^2) and its damping ratio, a little under critical so the figure bounces into place */
const K = 520;
const ZETA = 0.72;
const C = 2 * ZETA * Math.sqrt(K);
/** gravity, in units/s^2 */
const G = 1500;
/** velocity kept per step in the air, and along the ground */
const AIR = 0.9988;
const FRICTION = 0.9;
/**
 * Held, the air is thicker and nothing moves faster than this (units/s). A
 * fast drag otherwise hands the body enough speed to swing right over the
 * top of the hand, and it whirls round it like a sling.
 */
const AIR_HELD = 0.9935;
const SPEED_HELD = 900;

export interface Look {
  x: number;
  y: number;
  /** how much the figure is paying attention, 0 to 1 */
  a: number;
}

/**
 * Everything the figure is doing besides standing and watching, each a weight
 * or an amount, so a change of posture is a number easing rather than a cut.
 */
export interface Act {
  /** down on one knee, the middle of getting up and of landing hard on its feet */
  crouch: number;
  /** which way it faces while kneeling, -1 or 1 */
  side: number;
  /** sitting on the floor, knees up */
  sit: number;
  /** asleep: the head drops to one side */
  droop: number;
  /** a head shake, in radians at its widest */
  shake: number;
  /** one hand scratching the head, and which hand */
  scratch: number;
  scratchSide: number;
  /** the right hand brushing dust off the body */
  brush: number;
  /** both hands on the hips */
  akimbo: number;
  /** a lean away from something, in radians */
  flinch: number;
  /** the hips shifted sideways (units) */
  shift: number;
  /** walking: how much, where in the stride, and which way */
  walk: number;
  walkPhase: number;
  walkDir: number;
  /** dancing on the spot to a song, 0 to 1 */
  dance: number;
}

export const REST_ACT: Act = {
  crouch: 0,
  side: 1,
  sit: 0,
  droop: 0,
  shake: 0,
  scratch: 0,
  scratchSide: 1,
  brush: 0,
  akimbo: 0,
  flinch: 0,
  shift: 0,
  walk: 0,
  walkPhase: 0,
  walkDir: 1,
  dance: 0,
};

/**
 * The dance's beat (rad/s), about 104 a minute. The page knows that a song is
 * playing and not its tempo, so this is one easy pace that sits under most
 * songs. It is also well under the pose spring's own 22.8 rad/s, so the body
 * follows the beat instead of ringing on it.
 */
const BEAT = 10.9;

export interface Rig {
  u: number;
  w: number;
  h: number;
  /** the surface the pose stands on: the floor, or the slab when it is up there */
  ground: number;
  /** what a falling body lands on: the bottom of its world, and one ledge it can land on from above */
  floor: number;
  slab: Slab | null;
  /** whether any point touched a surface in the last step */
  contact: boolean;
  x: Float64Array;
  y: Float64Array;
  px: Float64Array;
  py: Float64Array;
  tx: Float64Array;
  ty: Float64Array;
  /** extra acceleration on each point this frame (units/s^2): kicks, reaches, the righting reflex */
  fx: Float64Array;
  fy: Float64Array;
  bend: number[];
  /** the hardest any point hit the floor since this was last cleared (units/s), and whether it was the head */
  hit: number;
  hitHead: boolean;
  /** the point that took that hit */
  hitAt: number;
  /** the surface that hit was on */
  hitY: number;
}

/** A ledge that holds what lands on it from above and lets anything below pass up through it */
export interface Slab {
  x0: number;
  x1: number;
  y: number;
}

const clamp = (v: number, lo: number, hi: number) =>
  v < lo ? lo : v > hi ? hi : v;

const smooth = (e0: number, e1: number, v: number) => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Two-bone IK: the joint between `a` and an end aimed at (ex, ey). The end is
 * pulled inside reach first, and of the two bends the one further `side` wins,
 * with a lean toward the ground, so an elbow or a knee points out and down.
 */
function ik(
  ax: number,
  ay: number,
  ex: number,
  ey: number,
  l1: number,
  l2: number,
  side: number,
) {
  let dx = ex - ax;
  let dy = ey - ay;
  const raw = Math.hypot(dx, dy) || 1;
  const d = clamp(raw, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.01);
  dx /= raw;
  dy /= raw;
  const angle = Math.acos(
    clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1),
  );
  let best = { mx: 0, my: 0, score: -Infinity };
  for (const s of [1, -1]) {
    const c = Math.cos(s * angle);
    const sn = Math.sin(s * angle);
    const mx = ax + (dx * c - dy * sn) * l1;
    const my = ay + (dx * sn + dy * c) * l1;
    const score = side * (mx - ax) + 0.3 * (my - ay);
    if (score > best.score) best = { mx, my, score };
  }
  return { mx: best.mx, my: best.my, ex: ax + dx * d, ey: ay + dy * d };
}

/**
 * A posture, before the joints are solved: where the hips are, the spine's
 * lean, the head's tilt, and where each hand and foot is aiming. Postures mix
 * by mixing these numbers, and `solve` turns the mix into joints.
 */
interface Spec {
  px: number;
  py: number;
  lean: number;
  tilt: number;
  /** left hand x y, right hand x y */
  hands: number[];
  /** left foot x y, right foot x y */
  feet: number[];
}

function mix(a: Spec, b: Spec, t: number) {
  if (t <= 0) return;
  const m = (p: number, q: number) => p * (1 - t) + q * t;
  a.px = m(a.px, b.px);
  a.py = m(a.py, b.py);
  a.lean = m(a.lean, b.lean);
  a.tilt = m(a.tilt, b.tilt);
  for (let i = 0; i < 4; i++) {
    a.hands[i] = m(a.hands[i], b.hands[i]);
    a.feet[i] = m(a.feet[i], b.feet[i]);
  }
}

/** Where the neck sits for a spec, which the hands and the head hang off */
const neckOf = (s: Spec, u: number) => ({
  x: s.px + Math.sin(s.lean) * LEN.spine * u,
  y: s.py - Math.cos(s.lean) * LEN.spine * u,
});

/** Standing, watching the pointer: the hand or foot on its side reaches for it */
function stand(
  r: Rig,
  anchor: number,
  time: number,
  look: Look,
  still: boolean,
  act: Act,
): Spec {
  const { u, ground: g } = r;
  const a = look.a;
  const wk = act.walk;
  const dir = act.walkDir;
  const breathe = still ? 0 : Math.sin(time * 2.1);
  const sway = still ? 0 : Math.sin(time * 0.9) * 0.02;
  const leg = (LEN.thigh + LEN.shin) * u;
  // a dance is small and stays on the spot, sized for the mascot, where a unit
  // is a third of a pixel: the hips dip once a beat and swing
  // across the feet once every two, and it gives way to a walk or to attention
  const dn = still ? 0 : act.dance * (1 - wk) * (1 - 0.5 * a);
  const dip = dn * (0.5 - 0.5 * Math.cos(time * BEAT));
  const swing2 = dn * Math.sin(time * BEAT * 0.5);
  const px = anchor + swing2 * 6.5 * u;
  // the pelvis sits a touch under a straight leg, so the knees keep a bend
  // a walk bobs the hips, highest as a leg passes under them, and leans into the step
  const py =
    g -
    leg * 0.96 +
    breathe * 0.5 * u +
    dip * 5 * u -
    wk * Math.abs(Math.cos(act.walkPhase)) * 1.8 * u;
  const lean =
    sway +
    a * clamp((look.x - px) / (r.w * 0.5), -1, 1) * 0.18 +
    wk * dir * 0.07 -
    // the shoulders stay over the feet while the hips swing out
    swing2 * 0.1;
  const s: Spec = {
    px,
    py,
    lean,
    tilt: 0,
    hands: [0, 0, 0, 0],
    feet: [0, 0, 0, 0],
  };
  const n = neckOf(s, u);
  s.tilt =
    lean +
    a * clamp((look.x - n.x) / (110 * u), -1, 1) * 0.38 +
    (still ? 0 : Math.sin(time * 1.3 + 1) * 0.02) +
    // the head rocks a little behind the hips
    dn * Math.sin(time * BEAT * 0.5 - 0.7) * 0.22;
  const sx = Math.sin(lean);
  const sy = -Math.cos(lean);
  const arm = (LEN.upper + LEN.fore) * u;
  for (const side of [-1, 1]) {
    const o = side < 0 ? 0 : 2;
    const swing = still ? 0 : Math.sin(time * 1.4 + side) * 1.2 * u;
    // each leg swings forward and back half a stride out of step with the other,
    // lifting while it swings forward, and each arm swings against its leg
    const ph = act.walkPhase + (side < 0 ? 0 : Math.PI);
    let hx =
      n.x +
      side * 17 * u +
      swing -
      sx * arm * 0.93 -
      wk * Math.sin(ph) * 9 * u * dir;
    // the hands pump in turn, one up on each beat
    let hy =
      n.y -
      sy * arm * 0.93 -
      dn * (0.5 + 0.5 * side * Math.sin(time * BEAT * 0.5)) * 11 * u;
    const dist = Math.hypot(look.x - n.x, look.y - n.y);
    const reach =
      a *
      smooth(-30 * u, 30 * u, (look.x - n.x) * side) *
      smooth(170 * u, 60 * u, dist) *
      smooth(py + 25 * u, py - 5 * u, look.y);
    if (reach > 0) {
      const k = Math.min(dist, arm * 0.96) / (dist || 1);
      hx += (n.x + (look.x - n.x) * k - hx) * reach;
      hy += (n.y + (look.y - n.y) * k - hy) * reach;
    }
    s.hands[o] = hx;
    s.hands[o + 1] = hy;

    const hipX = px + side * 3 * u;
    let fx =
      anchor +
      side * 17 * u * (1 - 0.55 * wk) +
      wk * Math.sin(ph) * 13 * u * dir;
    let fy = g - wk * Math.max(0, Math.cos(ph)) * 8 * u;
    const fd = Math.hypot(look.x - hipX, look.y - py);
    const lift =
      a *
      smooth(-25 * u, 25 * u, (look.x - px) * side) *
      smooth(150 * u, 55 * u, fd) *
      smooth(py - 5 * u, py + 25 * u, look.y);
    if (lift > 0) {
      const k = Math.min(fd, leg * 0.95) / (fd || 1);
      fx += (hipX + (look.x - hipX) * k - fx) * lift;
      fy += (Math.min(g, py + (look.y - py) * k) - fy) * lift;
    }
    s.feet[o] = fx;
    s.feet[o + 1] = fy;
  }
  return s;
}

/** Down on one knee, facing `side`, one hand on the raised knee and one on the floor */
function kneel(r: Rig, anchor: number, side: number): Spec {
  const { u, ground: g } = r;
  const lean = side * 0.32;
  const s: Spec = {
    px: anchor,
    py: g - 31 * u,
    lean,
    tilt: lean + side * 0.15,
    hands: [0, 0, 0, 0],
    feet: [0, 0, 0, 0],
  };
  const front = side < 0 ? 0 : 2;
  const back = 2 - front;
  s.feet[front] = anchor + side * 19 * u;
  s.feet[front + 1] = g;
  s.feet[back] = anchor - side * 34 * u;
  s.feet[back + 1] = g;
  s.hands[front] = anchor + side * 20 * u;
  s.hands[front + 1] = g - 26 * u;
  s.hands[back] = anchor + side * 32 * u;
  s.hands[back + 1] = g - 2 * u;
  return s;
}

/** Sitting on the floor, knees up and out, hands resting on them */
function sit(
  r: Rig,
  anchor: number,
  time: number,
  droop: number,
  still: boolean,
): Spec {
  const { u, ground: g } = r;
  const breathe = still
    ? 0
    : Math.sin(time * (2.1 - droop)) * (1 - droop * 0.5);
  const lean = droop * 0.12 + breathe * 0.012;
  const s: Spec = {
    px: anchor,
    py: g - 7 * u,
    lean,
    tilt: lean + droop * 0.55,
    hands: [0, 0, 0, 0],
    feet: [0, 0, 0, 0],
  };
  for (const side of [-1, 1]) {
    const o = side < 0 ? 0 : 2;
    s.feet[o] = anchor + side * 27 * u;
    s.feet[o + 1] = g;
    s.hands[o] = anchor + side * (24 + droop * 4) * u;
    s.hands[o + 1] = g - (30 - droop * 10) * u;
  }
  return s;
}

/** Turns a spec into joints: the spine and head straight off it, elbows and knees by IK */
function solve(r: Rig, s: Spec) {
  const { u, tx, ty } = r;
  const n = neckOf(s, u);
  tx[PELVIS] = s.px;
  ty[PELVIS] = s.py;
  tx[NECK] = n.x;
  ty[NECK] = n.y;
  tx[HEAD] = n.x + Math.sin(s.tilt) * LEN.head * u;
  ty[HEAD] = n.y - Math.cos(s.tilt) * LEN.head * u;
  const arms: [number, number, number, number][] = [
    [-1, ELBOW_L, HAND_L, 0],
    [1, ELBOW_R, HAND_R, 2],
  ];
  for (const [side, elbow, hand, o] of arms) {
    const j = ik(
      n.x,
      n.y,
      s.hands[o],
      s.hands[o + 1],
      LEN.upper * u,
      LEN.fore * u,
      side,
    );
    tx[elbow] = j.mx;
    ty[elbow] = j.my;
    tx[hand] = j.ex;
    ty[hand] = j.ey;
  }
  const legs: [number, number, number, number][] = [
    [-1, KNEE_L, FOOT_L, 0],
    [1, KNEE_R, FOOT_R, 2],
  ];
  for (const [side, knee, foot, o] of legs) {
    const hipX = s.px + side * 3 * u;
    const j = ik(
      hipX,
      s.py,
      s.feet[o],
      s.feet[o + 1],
      LEN.thigh * u,
      LEN.shin * u,
      side,
    );
    tx[knee] = j.mx;
    ty[knee] = j.my;
    tx[foot] = j.ex;
    ty[foot] = j.ey;
  }
}

/** Writes this frame's pose into `tx` and `ty`: standing at `anchor`, mixed with whatever `act` says */
export function pose(
  r: Rig,
  anchor: number,
  time: number,
  look: Look,
  still: boolean,
  act: Act = REST_ACT,
) {
  const u = r.u;
  const s = stand(r, anchor + act.shift, time, look, still, act);
  mix(s, sit(r, anchor, time, act.droop, still), act.sit);
  mix(s, kneel(r, anchor, act.side), act.crouch);

  s.lean += act.flinch;
  s.tilt += act.flinch * 1.3 + Math.sin(time * 22) * act.shake;
  const n = neckOf(s, u);

  // one hand comes up and scratches behind the head
  if (act.scratch > 0) {
    const o = act.scratchSide < 0 ? 0 : 2;
    const hx =
      n.x +
      Math.sin(s.tilt) * LEN.head * u +
      act.scratchSide * HEAD_R * 0.95 * u;
    const hy =
      n.y -
      Math.cos(s.tilt) * LEN.head * u -
      HEAD_R * 0.3 * u +
      Math.sin(time * 19) * 2.5 * u;
    s.hands[o] += (hx - s.hands[o]) * act.scratch;
    s.hands[o + 1] += (hy - s.hands[o + 1]) * act.scratch;
  }
  // the right hand sweeps down the body and back
  if (act.brush > 0) {
    const t = 0.5 + 0.5 * Math.sin(time * 13);
    const bx = n.x + (s.px - n.x) * (0.25 + t * 0.55) + 7 * u;
    const by = n.y + (s.py - n.y) * (0.25 + t * 0.55);
    s.hands[2] += (bx - s.hands[2]) * act.brush;
    s.hands[3] += (by - s.hands[3]) * act.brush;
  }
  // hands on the hips, elbows out
  if (act.akimbo > 0) {
    for (const side of [-1, 1]) {
      const o = side < 0 ? 0 : 2;
      s.hands[o] += (s.px + side * 12 * u - s.hands[o]) * act.akimbo;
      s.hands[o + 1] += (s.py - 7 * u - s.hands[o + 1]) * act.akimbo;
    }
  }
  solve(r, s);
}

export function makeRig(w: number, h: number, u: number, ground: number): Rig {
  const r: Rig = {
    u,
    w,
    h,
    ground,
    x: new Float64Array(N),
    y: new Float64Array(N),
    px: new Float64Array(N),
    py: new Float64Array(N),
    tx: new Float64Array(N),
    ty: new Float64Array(N),
    fx: new Float64Array(N),
    fy: new Float64Array(N),
    bend: [],
    hit: 0,
    hitHead: false,
    hitAt: -1,
    hitY: ground,
    floor: ground,
    slab: null,
    contact: false,
  };
  pose(r, w / 2, 0, { x: w / 2, y: 0, a: 0 }, true);
  r.x.set(r.tx);
  r.px.set(r.tx);
  r.y.set(r.ty);
  r.py.set(r.ty);
  r.bend = BEND.map(([a, b]) => Math.hypot(r.x[a] - r.x[b], r.y[a] - r.y[b]));
  return r;
}

function tie(
  r: Rig,
  a: number,
  b: number,
  rest: number,
  stiff: number,
  held: number,
) {
  const ia = a === held ? 0 : a === HEAD ? 0.7 : 1;
  const ib = b === held ? 0 : b === HEAD ? 0.7 : 1;
  const sum = ia + ib;
  if (sum === 0) return;
  const dx = r.x[b] - r.x[a];
  const dy = r.y[b] - r.y[a];
  const d = Math.hypot(dx, dy) || 1e-6;
  const k = ((d - rest) / d / sum) * stiff;
  r.x[a] += dx * k * ia;
  r.y[a] += dy * k * ia;
  r.x[b] -= dx * k * ib;
  r.y[b] -= dy * k * ib;
}

/**
 * One fixed step. `held` is the point pinned to the hand, or -1, and (hx, hy)
 * where the hand is at the end of this step.
 */
export function step(r: Rig, w: number, held: number, hx: number, hy: number) {
  const { u, x, y, px, py, tx, ty } = r;
  const dt2 = DT * DT;
  for (let i = 0; i < N; i++) {
    if (i === held) {
      px[i] = x[i];
      py[i] = y[i];
      x[i] = hx;
      y[i] = hy;
      continue;
    }
    const vx = (x[i] - px[i]) / DT;
    const vy = (y[i] - py[i]) / DT;
    const ax = w * (K * (tx[i] - x[i]) - C * vx) + r.fx[i] * u;
    const ay =
      G * u * (1 - w) + w * (K * (ty[i] - y[i]) - C * vy) + r.fy[i] * u;
    const air = held >= 0 ? AIR_HELD : AIR;
    let mx = (x[i] - px[i]) * air + ax * dt2;
    let my = (y[i] - py[i]) * air + ay * dt2;
    if (held >= 0) {
      const cap = SPEED_HELD * u * DT;
      const m = Math.hypot(mx, my);
      if (m > cap) {
        mx *= cap / m;
        my *= cap / m;
      }
    }
    const nx = x[i] + mx;
    const ny = y[i] + my;
    px[i] = x[i];
    py[i] = y[i];
    x[i] = nx;
    y[i] = ny;
  }
  for (let it = 0; it < 8; it++) {
    for (const [a, b, len] of BONES) tie(r, a, b, len * u, 1, held);
    for (let k = 0; k < BEND.length; k++)
      // the ties hold a limp body's shape and fade as the pose takes over, or the
      // one between the knees stops a pair of crossed legs from uncrossing
      tie(r, BEND[k][0], BEND[k][1], r.bend[k], BEND[k][2] * (1 - w), held);
  }
  r.contact = false;
  for (let i = 0; i < N; i++) {
    if (i === held) continue;
    const rad = (i === HEAD ? HEAD_R : 2) * u;
    const off = i === HEAD ? rad : 0;
    // the floor holds everything; the slab holds what comes down onto it from above
    let surface = y[i] > r.floor - off ? r.floor : Number.POSITIVE_INFINITY;
    const sl = r.slab;
    if (
      sl &&
      x[i] >= sl.x0 &&
      x[i] <= sl.x1 &&
      y[i] > sl.y - off &&
      py[i] <= sl.y - off + 1
    )
      surface = Math.min(surface, sl.y);
    if (surface !== Number.POSITIVE_INFINITY) {
      const floor = surface - off;
      const vy = y[i] - py[i];
      r.contact = true;
      r.hitY = surface;
      const hit = vy / DT / u;
      if (hit > r.hit) {
        r.hit = hit;
        r.hitHead = i === HEAD;
        r.hitAt = i;
      }
      y[i] = floor;
      py[i] = floor + vy * 0.2;
      // friction is for a limp body; a standing one's feet are placed by the pose,
      // and friction on every step a foot rests on the floor glues it there
      px[i] = x[i] - (x[i] - px[i]) * (1 - (1 - FRICTION) * (1 - w));
    }
    if (x[i] < rad) {
      x[i] = rad;
      px[i] = rad + (x[i] - px[i]) * 0.3;
    } else if (x[i] > r.w - rad) {
      x[i] = r.w - rad;
      px[i] = r.w - rad + (x[i] - px[i]) * 0.3;
    }
    if (y[i] < rad) {
      y[i] = rad;
      py[i] = rad;
    }
  }
}

/** The fastest any point is moving (units/s) */
export function speed(r: Rig) {
  let best = 0;
  for (let i = 0; i < N; i++)
    best = Math.max(best, Math.hypot(r.x[i] - r.px[i], r.y[i] - r.py[i]) / DT);
  return best / r.u;
}

/** Whether every point has come to rest on its pose */
export function settled(r: Rig) {
  for (let i = 0; i < N; i++) {
    if (Math.abs(r.x[i] - r.tx[i]) + Math.abs(r.y[i] - r.ty[i]) > 0.05)
      return false;
    if (Math.abs(r.x[i] - r.px[i]) + Math.abs(r.y[i] - r.py[i]) > 0.002)
      return false;
  }
  return true;
}

/** The point a press at (qx, qy) grabs, and how far it is from the drawing */
export function nearest(r: Rig, qx: number, qy: number) {
  const { x, y } = r;
  let at = HEAD;
  let best = Math.abs(Math.hypot(qx - x[HEAD], qy - y[HEAD]) - HEAD_R * r.u);
  if (Math.hypot(qx - x[HEAD], qy - y[HEAD]) < HEAD_R * r.u) best = 0;
  for (const [a, b] of BONES) {
    const dx = x[b] - x[a];
    const dy = y[b] - y[a];
    const t = clamp(
      ((qx - x[a]) * dx + (qy - y[a]) * dy) / (dx * dx + dy * dy || 1),
      0,
      1,
    );
    const d = Math.hypot(qx - (x[a] + dx * t), qy - (y[a] + dy * t));
    if (d < best) {
      best = d;
      at = t < 0.5 ? a : b;
    }
  }
  return { at, distance: best };
}

/** Whether any point is on the floor */
export function grounded(r: Rig) {
  return r.contact;
}

/** Whether the figure is the right way up: head over hips, feet under them */
export function upright(r: Rig) {
  const { y, u } = r;
  return (
    y[HEAD] < y[PELVIS] - 25 * u &&
    y[FOOT_L] > y[PELVIS] &&
    y[FOOT_R] > y[PELVIS]
  );
}
