"use client";

import { useReducedMotion } from "motion/react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { bezier } from "@/lib/bezier";
import { approach } from "@/lib/lerp";
import { cn } from "@/lib/utils";
import {
  armFigure,
  playGrab,
  playHup,
  playStep,
  playThud,
  playWhoosh,
} from "./figure-sound";
import { circle, curve, limb, line, nib } from "./pen";
import {
  type Act,
  DT,
  ELBOW_L,
  ELBOW_R,
  FOOT_L,
  FOOT_R,
  grounded,
  HAND_L,
  HAND_R,
  HEAD,
  HEAD_R,
  HEIGHT,
  KNEE_L,
  KNEE_R,
  LIMBS,
  type Look,
  makeRig,
  NECK,
  nearest,
  PELVIS,
  pose,
  REST_ACT,
  type Rig,
  settled,
  speed,
  step,
  upright,
} from "./ragdoll";

/*
 * A stick figure drawn in pen that pays attention, and the engine for both of
 * its homes: the lab's stage and the mascot on the home page's rule.
 *
 * It watches a pointer, reaches for it, and flinches from a fast one. Grabbed,
 * it kicks and reaches for the hand that has it. Thrown, it rights itself in the
 * air and lands on its feet when it can, or lands in a heap and gets up through
 * a kneel. Left alone it looks around, scratches its head, sits, and sleeps.
 *
 * **Nothing renders.** Every state is a ref, and one frame loop steps the
 * physics, runs the state machine and paints the canvas.
 */

/** how close to the drawing a press grabs it (units) */
const GRAB = { mouse: 14, touch: 24 };
/** the pen redraws this many times a second */
const BOIL = 7;
/** how fast a grabbed point closes the gap to the pointer (s), and how far the held point trails it */
const SNAP_IN = 0.05;
const HAND_LAG = 0.045;
/** a hand still for longer than this before letting go throws nothing (ms) */
const STILL = 60;
/** the fastest a release may throw the figure (units/s) */
const FLING_MAX = 1100;
/** a heap on the floor gets up once it is this slow, or after this long */
const REST_SPEED = 160;
const REST_MAX = 1.3;
/** how long it stays down on one knee before standing (s) */
const KNEEL = 0.5;
/** a landing quieter than this makes no sound, and a throw slower than this no whoosh (units/s) */
const THUD_MIN = 220;
const WHOOSH_MIN = 320;
/** a pointer faster than this near the figure makes it flinch (units/s) */
const FLINCH_SPEED = 2600;
/** seconds alone before it starts fidgeting, sits down, falls asleep */
const IDLE = { fidget: 3, sit: 18, sleep: 26 };

type Mode = "stand" | "held" | "fall" | "rise";
type Gesture =
  | "shake"
  | "brush"
  | "cross"
  | "scratch"
  | "look"
  | "shift"
  | "wake"
  | "walk";
type Face =
  | "normal"
  | "panic"
  | "worried"
  | "wide"
  | "dizzy"
  | "cross"
  | "squeeze"
  | "sleep";

const DURATION: Record<Gesture, number> = {
  shake: 0.7,
  brush: 1.1,
  cross: 1.5,
  scratch: 1.6,
  look: 2.4,
  shift: 2,
  wake: 0.7,
  // a walk ends when it gets there, not on a clock
  walk: 60,
};

/** walking pace (units/s), and how far one step carries it (units) */
const WALK_SPEED = 42;
const STRIDE = 13;

interface Effect {
  kind: "dust" | "burst";
  x: number;
  y: number;
  t: number;
  power: number;
}

const clamp = (v: number, lo: number, hi: number) =>
  v < lo ? lo : v > hi ? hi : v;

/** eases in over the first 0.15s and out over the last 0.2s of a gesture */
const envelope = (t: number, d: number) =>
  clamp(Math.min(t / 0.15, (d - t) / 0.2), 0, 1);

type FigureProps =
  | { variant: "lab" }
  | {
      variant: "mascot";
      /** the page's rule, which the mascot stands on and can land on */
      slab: RefObject<HTMLElement | null>;
      /** false until it is time to draw itself in */
      show: boolean;
      /** a song is playing, so at rest it dances and does not sit down */
      dance: boolean;
    };

/** how long the mascot takes to draw itself in (s) */
const DRAW_IN = 1.5;
/**
 * It rises out from behind the rule as it draws, on the Spotify cover's own
 * move: `cover-reveal` is 460ms on this curve, a slide out from behind the
 * avatar with a fade. The figure is taller than the cover, so it takes a little
 * longer over the same curve.
 */
const EMERGE = 0.52;
const EMERGE_EASE = bezier(0.22, 1, 0.36, 1);

export function Figure(props: FigureProps) {
  const mascot = props.variant === "mascot";
  const slabEl = props.variant === "mascot" ? props.slab : null;
  const show = props.variant === "mascot" ? props.show : true;
  const danceRef = useRef(false);
  danceRef.current = props.variant === "mascot" && props.dance;
  const reduced = useReducedMotion() ?? false;
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  /** the canvas's own size */
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  /**
   * The world the figure lives in. The lab's is its stage. The mascot's is the
   * whole page in page coordinates, drawn through a window-sized canvas offset
   * by the scroll, so it can be thrown anywhere and stays put as the page scrolls.
   */
  const world = useRef({ w: 0, h: 0, sx: 0, sy: 0 });
  /** how far the mascot has drawn itself in, 0 to 1; -1 while it is not there yet */
  const reveal = useRef(mascot ? -1 : 1);
  const onSlab = useRef(mascot);
  const clipped = useRef(false);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const ink = useRef({ primary: "#1a1a1a", muted: "#9b9b9b", rule: "#dcdcdc" });
  const rig = useRef<Rig | null>(null);

  // the state machine
  const mode = useRef<Mode>("stand");
  const weight = useRef(1);
  const wTau = useRef(0.12);
  const anchor = useRef(0);
  const anchorGoal = useRef(0);
  const since = useRef(0);
  const clock = useRef(0);
  const blinkAt = useRef(2.4);
  const airborne = useRef(false);
  const panic = useRef(0);
  const act = useRef<Act>({ ...REST_ACT });
  const goal = useRef({ sit: 0, droop: 0, crouch: 0 });
  const gesture = useRef<{ kind: Gesture; t: number } | null>(null);
  const flinch = useRef({ t: 0, dir: 1 });
  const walkTo = useRef(0);
  const idle = useRef({ t: 0, next: 0 });
  const effects = useRef<Effect[]>([]);
  const lastThud = useRef(0);

  // what the figure is looking at: where the pointer is, eased, and how much it cares
  const look = useRef<Look>({ x: 0, y: 0, a: 0 });
  const target = useRef({ x: 0, y: 0, a: 0 });
  const pointer = useRef({ x: 0, y: 0, t: 0 });
  const keyLook = useRef(0);

  // the hand: which point it holds, where the pointer is, the gap a grab closes, its speed
  const hand = useRef({
    id: -1,
    at: -1,
    mouse: true,
    x: 0,
    y: 0,
    ox: 0,
    oy: 0,
    hx: 0,
    hy: 0,
    vx: 0,
    vy: 0,
    t: 0,
  });

  const visible = useRef(false);
  const frame = useRef(0);
  const last = useRef(0);
  const spare = useRef(0);

  const begin = (kind: Gesture) => {
    gesture.current = { kind, t: 0 };
    if (kind === "scratch")
      act.current.scratchSide = Math.random() < 0.5 ? -1 : 1;
  };

  /* ---------------------------------------------------------------- paint */

  const face = (): Face => {
    const m = mode.current;
    if (m === "held") return panic.current > 0.5 ? "panic" : "worried";
    if (m === "fall") return airborne.current ? "wide" : "dizzy";
    if (m === "rise") return since.current < KNEEL * 0.9 ? "dizzy" : "normal";
    const g = gesture.current;
    if (g?.kind === "cross") return "cross";
    if (g?.kind === "wake") return "wide";
    if (flinch.current.t > 0) return "squeeze";
    if (act.current.droop > 0.55) return "sleep";
    return "normal";
  };

  const paint = (boil: number) => {
    const c = canvas.current;
    const r = rig.current;
    if (!c || !r) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    // the clip a draw-in frame left behind is undone before anything else
    if (clipped.current) {
      ctx.restore();
      clipped.current = false;
    }
    const { w: cw, h: ch, dpr } = size.current;
    const { w } = world.current;
    const { u, x, y, ground } = r;
    const k = nib(u);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const rv = reveal.current;
    if (rv < 0) return;
    ctx.translate(-world.current.sx, -world.current.sy);
    // drawing in, it comes up from behind the rule: clipped at the line, rising and fading in
    if (mascot && rv < 1 && r.slab) {
      const e = EMERGE_EASE(clamp((rv * DRAW_IN) / EMERGE, 0, 1));
      c.style.opacity = String(e);
      ctx.save();
      clipped.current = true;
      ctx.beginPath();
      ctx.rect(r.slab.x0 - 1e4, r.slab.y - 1e4, 2e4, 1e4);
      ctx.clip();
      ctx.translate(0, (1 - e) * HEIGHT * u * 0.75);
    } else if (mascot && c.style.opacity !== "1") c.style.opacity = "1";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // the lab draws its own floor and the figure's shadow on it; the mascot stands on the page's rule
    if (!mascot) {
      ctx.strokeStyle = ink.current.rule;
      line(ctx, w * 0.08, ground, w * 0.92, ground, boil * 97 + 1, u);
      const lift = clamp((ground - Math.max(...y)) / (160 * u), 0, 1);
      ctx.globalAlpha = 0.09 * (1 - lift);
      ctx.fillStyle = ink.current.primary;
      ctx.beginPath();
      ctx.ellipse(
        x[PELVIS],
        ground + 2 * u,
        (26 + 20 * lift) * u,
        3.2 * u,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // speed lines behind a body in flight
    if (mode.current === "fall" && airborne.current) {
      const vx = (x[PELVIS] - r.px[PELVIS]) / DT;
      const vy = (y[PELVIS] - r.py[PELVIS]) / DT;
      const v = Math.hypot(vx, vy) / u;
      if (v > 650) {
        const ux = vx / (v * u);
        const uy = vy / (v * u);
        const len = Math.min(v * 0.035, 34) * u;
        ctx.strokeStyle = ink.current.muted;
        ctx.globalAlpha = clamp((v - 650) / 700, 0, 0.6);
        ctx.lineWidth = Math.max(1, u);
        const cx = (x[PELVIS] + x[NECK]) / 2;
        const cy = (y[PELVIS] + y[NECK]) / 2;
        for (const o of [-1, 0, 1]) {
          const sx = cx - ux * 22 * u - uy * o * 9 * u;
          const sy = cy - uy * 22 * u + ux * o * 9 * u;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(
            sx - ux * len * (o ? 0.7 : 1),
            sy - uy * len * (o ? 0.7 : 1),
          );
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }

    // dust and impact lines where it hit the floor
    ctx.strokeStyle = ink.current.muted;
    for (const e of effects.current) {
      if (e.kind === "dust") {
        const life = e.t / 0.55;
        ctx.globalAlpha = (1 - life) * 0.8;
        ctx.lineWidth = Math.max(0.8, 0.9 * u);
        for (const side of [-1, 1]) {
          for (const j of [0, 1]) {
            const d = (6 + life * (22 + j * 12) * e.power) * u;
            ctx.beginPath();
            ctx.arc(
              e.x + side * d,
              e.y - (2 + life * 7 + j * 3) * u,
              (2 + life * 5) * u * (j ? 0.7 : 1),
              0,
              Math.PI * 2,
            );
            ctx.stroke();
          }
        }
      } else {
        const life = e.t / 0.3;
        ctx.globalAlpha = 1 - life;
        ctx.lineWidth = Math.max(1, 1.2 * u);
        for (const a of [-2.2, -1.57, -0.94]) {
          const r0 = (8 + life * 10) * u;
          const r1 = r0 + 7 * e.power * u;
          ctx.beginPath();
          ctx.moveTo(e.x + Math.cos(a) * r0, e.y + Math.sin(a) * r0);
          ctx.lineTo(e.x + Math.cos(a) * r1, e.y + Math.sin(a) * r1);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;

    // the body is one curve from the head's rim through the neck to the hips,
    // and each arm and leg is one curve, folding along its length
    ctx.strokeStyle = ink.current.primary;
    const hdx = x[HEAD] - x[NECK];
    const hdy = y[HEAD] - y[NECK];
    const hl = Math.hypot(hdx, hdy) || 1;
    const seed = boil * 97 + 10;
    const rimX = x[HEAD] - (hdx / hl) * HEAD_R * u;
    const rimY = y[HEAD] - (hdy / hl) * HEAD_R * u;
    // drawing in, each stroke is cut to how far the pen has got along it, in the
    // order a hand draws a stick figure: head, body, arms, legs
    const part = (a: number, b: number) => clamp((rv - a) / (b - a), 0, 1);
    const draw = (pts: [number, number][], p: number, sd: number) => {
      if (p <= 0) return;
      curve(
        ctx,
        p >= 1 ? pts : pts.slice(0, Math.max(2, Math.ceil(pts.length * p))),
        sd,
        u,
      );
    };
    circle(ctx, x[HEAD], y[HEAD], HEAD_R * u, boil * 97 + 40, u, part(0, 0.24));
    draw(
      limb(rimX, rimY, x[NECK], y[NECK], x[PELVIS], y[PELVIS], 16),
      part(0.2, 0.42),
      seed,
    );
    LIMBS.forEach(([root, joint, end], i) => {
      draw(
        limb(x[root], y[root], x[joint], y[joint], x[end], y[end]),
        part(0.38 + i * 0.12, 0.56 + i * 0.12),
        seed + joint,
      );
    });
    if (rv < 0.94) return;

    // the face, in the head's own frame
    const R = HEAD_R * u;
    const upx = hdx / hl;
    const upy = hdy / hl;
    const rx = -upy;
    const ry = upx;
    const l = look.current;
    const dx = l.x - x[HEAD];
    const dy = l.y - y[HEAD];
    const dl = Math.hypot(dx, dy) || 1;
    const glance = Math.min(1, dl / (90 * u)) * l.a;
    const f = face();
    const still = f === "normal" || f === "cross";
    const gx = still ? (dx / dl) * glance * R * 0.3 : 0;
    const gy = still ? (dy / dl) * glance * R * 0.3 : 0;
    const at = (side: number, up: number) => ({
      x: x[HEAD] + rx * side * 0.36 * R + upx * up * R + gx,
      y: y[HEAD] + ry * side * 0.36 * R + upy * up * R + gy,
    });
    const seg = (ax: number, ay: number, bx: number, by: number) => {
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    };
    const s = Math.max(2.2 * u, 1.3);
    ctx.lineWidth = Math.max(1.8 * u, 1.1);
    ctx.fillStyle = ink.current.primary;
    const blink = clock.current > blinkAt.current - 0.12;
    for (const side of [-1, 1]) {
      const e = at(side, 0.05);
      if (f === "panic" || f === "worried" || f === "squeeze") {
        // squeezed shut: a chevron pointing in
        seg(
          e.x - rx * side * s,
          e.y - ry * side * s - upy * s * 0.8 - 0,
          e.x + rx * side * s * 0.2,
          e.y + ry * side * s * 0.2,
        );
        seg(
          e.x + rx * side * s * 0.2,
          e.y + ry * side * s * 0.2,
          e.x - rx * side * s,
          e.y - ry * side * s + upy * s * 0.8,
        );
      } else if (f === "dizzy") {
        seg(e.x - s, e.y - s, e.x + s, e.y + s);
        seg(e.x + s, e.y - s, e.x - s, e.y + s);
      } else if (f === "wide") {
        ctx.beginPath();
        ctx.arc(e.x, e.y, Math.max(2.6 * u, 1.4), 0, Math.PI * 2);
        ctx.stroke();
      } else if (f === "sleep" || (f === "normal" && blink)) {
        seg(e.x - rx * s, e.y - ry * s, e.x + rx * s, e.y + ry * s);
      } else {
        ctx.beginPath();
        ctx.arc(e.x, e.y, Math.max(1.9 * u, 0.9), 0, Math.PI * 2);
        ctx.fill();
        if (f === "cross") {
          // a brow slanting down toward the middle
          const b = at(side, 0.42);
          seg(
            b.x + rx * side * s,
            b.y + ry * side * s + upy * s * 0.5,
            b.x - rx * side * s * 0.6,
            b.y - ry * side * s * 0.6 - upy * s * 0.5,
          );
        }
      }
    }
    const m = at(0, -0.45);
    if (f === "panic" || f === "wide") {
      ctx.beginPath();
      ctx.arc(
        m.x,
        m.y,
        Math.max((f === "panic" ? 3.4 : 2.6) * u, 1.3),
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    } else if (f === "worried" || f === "dizzy") {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const t = i / 4 - 0.5;
        const px = m.x + rx * t * 9 * u + upx * (i % 2 ? 1 : -1) * 1.2 * u;
        const py = m.y + ry * t * 9 * u + upy * (i % 2 ? 1 : -1) * 1.2 * u;
        if (i) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.stroke();
    } else if (f === "cross") {
      seg(
        m.x - rx * 3.5 * u,
        m.y - ry * 3.5 * u,
        m.x + rx * 3.5 * u,
        m.y + ry * 3.5 * u,
      );
    }

    // sleep: three z's drifting up off the head
    const droop = act.current.droop;
    if (droop > 0.5) {
      ctx.strokeStyle = ink.current.muted;
      ctx.lineWidth = Math.max(1.2 * u, 0.9);
      for (let i = 0; i < 3; i++) {
        const p = (clock.current * 0.4 + i / 3) % 1;
        const zx = x[HEAD] + (10 + p * 12) * k;
        const zy = y[HEAD] - R - p * 30 * k;
        const zs = (2.4 + p * 2.6) * k;
        ctx.globalAlpha = Math.sin(Math.PI * p) * (droop - 0.5) * 2;
        ctx.beginPath();
        ctx.moveTo(zx - zs, zy - zs);
        ctx.lineTo(zx + zs, zy - zs);
        ctx.lineTo(zx - zs, zy + zs);
        ctx.lineTo(zx + zs, zy + zs);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  };

  /* ---------------------------------------------------------- the machine */

  /** Stands the pose on a surface: the slab if that is what it came to rest on, or the floor */
  const settleOn = (r: Rig, surface: number) => {
    onSlab.current = !!r.slab && Math.abs(surface - r.slab.y) < 1;
    r.ground = onSlab.current && r.slab ? r.slab.y : r.floor;
  };

  /** The surface right under the hips: the slab if the hips are over it and not below it, else the floor */
  const under = (r: Rig) => {
    const sl = r.slab;
    const x = r.x[PELVIS];
    if (sl && x >= sl.x0 && x <= sl.x1 && r.y[PELVIS] <= sl.y + 2) return sl.y;
    return r.floor;
  };

  /** Where along its surface the figure may stand */
  const range = (r: Rig): [number, number] => {
    const pad = 16 * r.u;
    if (onSlab.current && r.slab) return [r.slab.x0 + pad, r.slab.x1 - pad];
    const { w } = world.current;
    return mascot ? [pad * 2, w - pad * 2] : [w * 0.06, w * 0.94];
  };

  const landOnFeet = (r: Rig, impact: number) => {
    const vx = (r.x[PELVIS] - r.px[PELVIS]) / DT;
    const dir = Math.sign(vx) || 1;
    mode.current = "stand";
    wTau.current = 0.04;
    settleOn(r, under(r));
    const [lo, hi] = range(r);
    act.current.side = dir;
    act.current.crouch = clamp(impact / 1200, 0.25, 0.85);
    goal.current.crouch = 0;
    anchor.current = clamp(r.x[PELVIS], lo, hi);
    // the stumble: a step on in the direction it was moving
    anchorGoal.current = clamp(
      anchor.current + dir * Math.min((Math.abs(vx) / r.u) * 0.04, 16) * r.u,
      lo,
      hi,
    );
    playStep(impact / 1000);
    if (impact > 350)
      effects.current.push({
        kind: "dust",
        x: r.x[PELVIS],
        y: r.hitY,
        t: 0,
        power: clamp(impact / 900, 0.4, 1),
      });
  };

  const beginRise = (r: Rig) => {
    mode.current = "rise";
    settleOn(r, under(r));
    const [lo, hi] = range(r);
    since.current = 0;
    wTau.current = 0.22;
    act.current.side = Math.sign(r.x[HEAD] - r.x[PELVIS]) || 1;
    act.current.crouch = 1;
    goal.current.crouch = 1;
    anchor.current = clamp(r.x[PELVIS], lo, hi);
    anchorGoal.current = anchor.current;
  };

  const forces = (r: Rig, still: boolean) => {
    r.fx.fill(0);
    r.fy.fill(0);
    if (still) return;
    const t = clock.current;
    const m = mode.current;
    if (m === "held") {
      // it kicks, harder the faster it is shaken, and reaches for the hand that has it
      const held = hand.current.at;
      const p = 0.3 + panic.current * 0.7;
      const phase = t * (8 + p * 7);
      const legs: [number, number, number][] = [
        [KNEE_L, FOOT_L, 0],
        [KNEE_R, FOOT_R, Math.PI],
      ];
      for (const [knee, foot, o] of legs) {
        if (held === knee || held === foot) continue;
        const a = (400 + 1500 * p) * (1 - (held === PELVIS ? 0.4 : 0));
        r.fx[foot] = Math.sin(phase + o) * a;
        r.fy[foot] = Math.cos(phase + o) * a * 0.5;
        r.fx[knee] = Math.sin(phase + o + 0.6) * a * 0.4;
      }
      const k = hand.current;
      const arms: [number, number][] = [
        [ELBOW_L, HAND_L],
        [ELBOW_R, HAND_R],
      ];
      for (const [elbow, hnd] of arms) {
        if (held === elbow || held === hnd) continue;
        const dx = (k.hx - r.x[hnd]) / r.u;
        const dy = (k.hy - r.y[hnd]) / r.u;
        const d = Math.hypot(dx, dy) || 1;
        const pull = Math.min(d * 16, 1300) / d;
        r.fx[hnd] =
          dx * pull + Math.sin(phase * 1.3 + hnd) * 500 * panic.current;
        r.fy[hnd] = dy * pull;
      }
    } else if (m === "fall" && airborne.current) {
      // the righting reflex: the head floats and the feet sink, so a slow fall turns feet first
      r.fy[HEAD] = -1100;
      r.fy[NECK] = -450;
      r.fy[KNEE_L] = r.fy[KNEE_R] = 300;
      r.fy[FOOT_L] = r.fy[FOOT_R] = 750;
      r.fx[HAND_L] = Math.sin(t * 14) * 500;
      r.fx[HAND_R] = Math.sin(t * 14 + 2) * 500;
    }
  };

  /** After the step: a falling figure lands on its feet, or lies there until it can get up */
  const contact = (r: Rig) => {
    if (mode.current !== "fall") return;
    const down = grounded(r);
    if (
      airborne.current &&
      down &&
      upright(r) &&
      r.hitAt !== HEAD &&
      r.hit < 1600
    ) {
      landOnFeet(r, r.hit);
      lastThud.current = performance.now();
    } else if (
      (down && speed(r) < REST_SPEED && since.current > 0.3) ||
      since.current > REST_MAX
    ) {
      beginRise(r);
    }
    airborne.current = !down;
    // the wait to get up counts time on a surface, not time since the throw
    if (!down) since.current = 0;
  };

  const machine = (r: Rig, dt: number, still: boolean) => {
    const A = act.current;
    const G = goal.current;
    since.current += dt;

    if (mode.current === "rise") {
      if (since.current > KNEEL) G.crouch = 0;
      if (since.current > KNEEL && A.crouch < 0.06) {
        mode.current = "stand";
        wTau.current = 0.12;
        playStep(0.3);
        playHup();
        if (!still)
          begin(
            (["shake", "brush", "cross"] as const)[
              Math.floor(Math.random() * 3)
            ],
          );
      }
    }

    // gestures run on their own clock and write into the act
    A.shake = 0;
    A.brush = 0;
    A.akimbo = 0;
    A.scratch = 0;
    let shift = 0;
    const alone =
      mode.current === "stand" &&
      target.current.a < 0.15 &&
      keyLook.current === 0;
    let walking = false;
    const g = gesture.current;
    if (g) {
      g.t += dt;
      const d = DURATION[g.kind];
      const env = envelope(g.t, d);
      if (g.kind === "shake") A.shake = 0.24 * env;
      else if (g.kind === "brush") A.brush = env;
      else if (g.kind === "cross") A.akimbo = env;
      else if (g.kind === "scratch") A.scratch = env;
      else if (g.kind === "shift")
        shift = Math.sin((Math.PI * g.t) / d) * 6 * r.u * A.side;
      else if (g.kind === "walk") {
        // it walks to the spot it picked, and stops early if someone comes near
        const left = walkTo.current - anchor.current;
        const there = Math.abs(left) < 3 * r.u || !alone;
        A.walk += ((there ? 0 : 1) - A.walk) * approach(there ? 0.12 : 0.2, dt);
        A.walkDir = Math.sign(left) || A.walkDir;
        const move = Math.min(Math.abs(left), WALK_SPEED * r.u * A.walk * dt);
        anchor.current += A.walkDir * move;
        anchorGoal.current = anchor.current;
        const before = A.walkPhase;
        A.walkPhase += ((Math.PI * WALK_SPEED) / STRIDE) * A.walk * dt;
        // a soft tap each time a foot is set down
        if (Math.floor(A.walkPhase / Math.PI) !== Math.floor(before / Math.PI))
          playStep(0.04);
        walking = true;
        if (there && A.walk < 0.04) {
          A.walk = 0;
          gesture.current = null;
        }
      }
      if (g.t >= d) gesture.current = null;
    }
    if (!walking) A.walk += (0 - A.walk) * approach(0.1, dt);
    A.shift += (shift - A.shift) * approach(0.2, dt);

    const fl = flinch.current;
    fl.t = Math.max(0, fl.t - dt);
    A.flinch = fl.t > 0 ? fl.dir * 0.3 * envelope(0.4 - fl.t, 0.4) : 0;

    // with a song on it dances where it stands, and stays on its feet
    const dancing = danceRef.current && !still;
    A.dance +=
      ((dancing && mode.current === "stand" ? 1 : 0) - A.dance) *
      approach(0.45, dt);

    // left alone it fidgets, then sits, then sleeps; attention wakes it
    const I = idle.current;
    if (!alone) I.t = 0;
    else I.t += dt;
    if (!still && mode.current === "stand") {
      if (
        I.t > IDLE.fidget &&
        I.t < IDLE.sit &&
        !gesture.current &&
        clock.current > I.next
      ) {
        // a dance keeps its spot, so it does not walk off or shift its weight
        const picks = dancing
          ? (["look", "scratch"] as const)
          : (["look", "scratch", "shift", "walk", "walk"] as const);
        const pick = picks[Math.floor(Math.random() * picks.length)];
        if (pick === "walk") {
          // somewhere along its surface, turning back if that way runs out
          const [lo, hi] = range(r);
          let dest =
            anchor.current +
            (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 140) * r.u;
          if (dest < lo || dest > hi) dest = 2 * anchor.current - dest;
          walkTo.current = clamp(dest, lo, hi);
        }
        begin(pick);
        I.next = clock.current + (dancing ? 7 : 3) + Math.random() * 3;
      }
      if (I.t > IDLE.sit && !dancing) G.sit = 1;
      if (I.t > IDLE.sleep && !dancing) G.droop = 1;
      if ((!alone || dancing) && (G.sit || A.sit > 0.2)) {
        if (A.droop > 0.4) begin("wake");
        G.sit = 0;
        G.droop = 0;
      }
    } else {
      G.sit = 0;
      G.droop = 0;
    }
    if (mode.current !== "stand") gesture.current = null;

    const ease = (key: "sit" | "droop" | "crouch", tau: number) => {
      A[key] += (G[key] - A[key]) * (still ? 1 : approach(tau, dt));
      if (Math.abs(G[key] - A[key]) < 0.002) A[key] = G[key];
    };
    ease("sit", G.sit ? 0.5 : 0.18);
    ease("droop", G.droop ? 0.9 : 0.12);
    ease(
      "crouch",
      mode.current === "rise" && since.current <= KNEEL ? 0.1 : 0.17,
    );

    // the stumble after a landing, and a hop back from a flinch
    anchor.current +=
      (anchorGoal.current - anchor.current) * approach(0.18, dt);
    const [lo, hi] = range(r);
    anchorGoal.current = clamp(anchorGoal.current, lo, hi);
    anchor.current = clamp(anchor.current, lo, hi);
  };

  /* ----------------------------------------------------------------- loop */

  const tick = (now: number) => {
    frame.current = 0;
    const r = rig.current;
    if (!r) return;
    const still = reducedRef.current;
    const dt = Math.min(0.05, last.current ? (now - last.current) / 1000 : DT);
    last.current = now;
    clock.current += dt;
    if (mascot) {
      measure(r);
      if (reveal.current < 0) {
        paint(0);
        last.current = 0;
        return;
      }
      if (reveal.current < 1)
        reveal.current = still ? 1 : Math.min(1, reveal.current + dt / DRAW_IN);
    }
    if (clock.current > blinkAt.current) {
      blinkAt.current = clock.current + 2.2 + Math.random() * 2.6;
    }

    // the look eases toward the pointer, or toward whatever a gesture is looking at
    const l = look.current;
    const t = target.current;
    if (keyLook.current > 0) {
      keyLook.current = Math.max(0, keyLook.current - dt);
      if (keyLook.current === 0) t.a = 0;
    }
    let lx = t.x;
    let ly = t.y;
    let la = t.a;
    const g = gesture.current;
    if (g?.kind === "walk") {
      // it looks where it is going
      lx = r.x[NECK] + act.current.walkDir * 140 * r.u;
      ly = r.y[HEAD];
      la = 0.5 * act.current.walk;
    } else if (g?.kind === "look") {
      lx = r.x[NECK] + Math.sin(g.t * 2.6) * 150 * r.u;
      ly = r.y[HEAD] - 10 * r.u;
      la = 0.8 * envelope(g.t, DURATION.look);
    } else if (g?.kind === "cross") {
      la = Math.max(la, 0.9);
    }
    if (act.current.droop > 0.3) la = 0;
    const lk = still ? 1 : approach(0.07, dt);
    l.x += (lx - l.x) * lk;
    l.y += (ly - l.y) * lk;
    l.a += (la - l.a) * (still ? 1 : approach(0.14, dt));

    // the hand closes the gap to the pointer over a moment, and trails it a little
    const k = hand.current;
    const holding = mode.current === "held" && k.at >= 0;
    const fromX = k.hx;
    const fromY = k.hy;
    if (holding) {
      const keep = 1 - approach(SNAP_IN, dt);
      k.ox *= keep;
      k.oy *= keep;
      const follow = approach(HAND_LAG, dt);
      k.hx += (k.x + k.ox - k.hx) * follow;
      k.hy += (k.y + k.oy - k.hy) * follow;
      const moving = performance.now() - k.t < 80;
      const p = moving ? clamp(Math.hypot(k.vx, k.vy) / (1200 * r.u), 0, 1) : 0;
      panic.current +=
        (p - panic.current) * approach(p > panic.current ? 0.08 : 0.4, dt);
    } else panic.current = 0;

    machine(r, dt, still);
    const goalW = mode.current === "stand" || mode.current === "rise" ? 1 : 0;
    weight.current +=
      (goalW - weight.current) * approach(goalW ? wTau.current : 0.025, dt);
    if (Math.abs(goalW - weight.current) < 0.002) weight.current = goalW;

    pose(r, anchor.current, clock.current, l, still, act.current);
    forces(r, still);

    if (still && mode.current === "stand" && weight.current === 1) {
      // reduced motion: a standing figure takes its pose in one step, no springs
      r.x.set(r.tx);
      r.y.set(r.ty);
      r.px.set(r.tx);
      r.py.set(r.ty);
      spare.current = 0;
    } else {
      spare.current += dt;
      let steps = Math.floor(spare.current / DT);
      if (steps > 16) {
        steps = 16;
        spare.current = 0;
      } else spare.current -= steps * DT;
      for (let s = 0; s < steps; s++) {
        const f = (s + 1) / steps;
        step(
          r,
          weight.current,
          holding ? k.at : -1,
          fromX + (k.hx - fromX) * f,
          fromY + (k.hy - fromY) * f,
        );
      }
    }

    contact(r);

    // a body landing thuds, by how hard it hit, never twice inside 130ms, and throws up dust
    if (
      r.hit > THUD_MIN &&
      mode.current !== "held" &&
      (mode.current !== "stand" || weight.current < 0.95) &&
      now - lastThud.current > 130
    ) {
      playThud((r.hit - THUD_MIN) / 900, r.hitHead);
      lastThud.current = now;
      if (!still && r.hit > 480 && r.hitAt >= 0) {
        const power = clamp(r.hit / 1100, 0.35, 1);
        effects.current.push({
          kind: "dust",
          x: r.x[r.hitAt],
          y: r.hitY,
          t: 0,
          power,
        });
        if (r.hit > 900)
          effects.current.push({
            kind: "burst",
            x: r.x[r.hitAt],
            y: r.hitY,
            t: 0,
            power,
          });
      }
    }
    r.hit = 0;
    r.hitAt = -1;

    for (const e of effects.current) e.t += dt;
    effects.current = effects.current.filter(
      (e) => e.t < (e.kind === "dust" ? 0.55 : 0.3),
    );

    const boil = still ? 0 : Math.floor(clock.current * BOIL);
    paint(boil);

    // under reduced motion nothing boils or breathes, so the loop can rest
    const resting =
      still &&
      mode.current === "stand" &&
      weight.current === 1 &&
      Math.abs(t.x - l.x) + Math.abs(t.y - l.y) + Math.abs(t.a - l.a) < 0.01 &&
      settled(r);
    if (visible.current && !resting) run();
    else last.current = 0;
  };

  const tickRef = useRef(tick);
  tickRef.current = tick;

  const run = () => {
    if (frame.current) return;
    frame.current = requestAnimationFrame((now) => tickRef.current(now));
  };

  /* ------------------------------------------------------------- gestures */

  const setCursor = (cursor: "none" | "grab" | "held") => {
    // the mascot's canvas takes no pointer, so its cursor is written to the page
    const el = mascot ? document.documentElement : stage.current;
    if (!el) return;
    const key = mascot ? "mascot" : "cursor";
    if (el.dataset[key] !== cursor) el.dataset[key] = cursor;
  };

  /** A pointer in the figure's world: the stage for the lab, the page for the mascot */
  const local = (e: { clientX: number; clientY: number }) => {
    if (mascot) {
      const { w, h } = world.current;
      const x = e.clientX + window.scrollX;
      const y = e.clientY + window.scrollY;
      return {
        x: clamp(x, 4, w - 4),
        y: clamp(y, 4, h - 4),
        rx: x,
        ry: y,
        inside: true,
      };
    }
    const b = canvas.current?.getBoundingClientRect();
    if (!b) return { x: 0, y: 0, rx: 0, ry: 0, inside: false };
    const x = e.clientX - b.left;
    const y = e.clientY - b.top;
    return {
      x: clamp(x, 4, b.width - 4),
      y: clamp(y, 4, b.height - 4),
      rx: x,
      ry: y,
      inside: x >= 0 && y >= 0 && x <= b.width && y <= b.height,
    };
  };

  /**
   * The mascot's world, read every frame: the page's size, the scroll, the
   * floor at the bottom of the page, and the rule as a slab. A figure standing
   * on the rule rides it when the rule moves.
   */
  const measure = (r: Rig) => {
    const doc = document.documentElement;
    world.current = {
      w: doc.clientWidth,
      h: doc.scrollHeight,
      sx: window.scrollX,
      sy: window.scrollY,
    };
    r.w = world.current.w;
    r.floor = world.current.h - 1;
    const el = slabEl?.current;
    if (el) {
      const b = el.getBoundingClientRect();
      r.slab = {
        x0: b.left + window.scrollX,
        x1: b.right + window.scrollX,
        y: b.top + window.scrollY,
      };
    }
    r.ground = onSlab.current && r.slab ? r.slab.y : r.floor;
  };

  const letGo = useRef<(released: boolean) => void>(() => {});
  letGo.current = (released) => {
    const k = hand.current;
    const r = rig.current;
    if (k.at < 0) return;
    if (r) {
      // the held point leaves with the hand's speed, unless the hand had stopped
      const thrown =
        released && !reducedRef.current && performance.now() - k.t <= STILL;
      const cap = FLING_MAX * r.u;
      const vx = thrown ? clamp(k.vx, -cap, cap) : 0;
      const vy = thrown ? clamp(k.vy, -cap, cap) : 0;
      r.px[k.at] = r.x[k.at] - vx * DT;
      r.py[k.at] = r.y[k.at] - vy * DT;
      const fling = Math.hypot(vx, vy) / r.u;
      if (fling > WHOOSH_MIN) playWhoosh(fling / FLING_MAX);
    }
    k.at = -1;
    k.id = -1;
    mode.current = "fall";
    airborne.current = true;
    since.current = 0;
    setCursor(k.mouse ? "grab" : "none");
    run();
  };

  const grab = useRef<(e: PointerEvent) => boolean>(() => false);
  grab.current = (e) => {
    const r = rig.current;
    if (!r || hand.current.at >= 0 || reveal.current < 1) return false;
    if (e.pointerType === "mouse" && e.button !== 0) return false;
    const p = local(e);
    if (!p.inside) return false;
    const reach =
      (e.pointerType === "touch" ? GRAB.touch : GRAB.mouse) * nib(r.u);
    const near = nearest(r, p.x, p.y);
    if (near.distance > reach) return false;
    armFigure();
    hand.current = {
      id: e.pointerId,
      at: near.at,
      mouse: e.pointerType === "mouse",
      x: p.x,
      y: p.y,
      ox: r.x[near.at] - p.x,
      oy: r.y[near.at] - p.y,
      hx: r.x[near.at],
      hy: r.y[near.at],
      vx: 0,
      vy: 0,
      t: performance.now(),
    };
    mode.current = "held";
    gesture.current = null;
    idle.current.t = 0;
    target.current = { x: p.x, y: p.y, a: 0 };
    playGrab();
    setCursor("held");
    run();
    return true;
  };

  const hover = useRef<(e: PointerEvent) => void>(() => {});
  hover.current = (e) => {
    const r = rig.current;
    if (!r) return;
    const p = local(e);
    const k = hand.current;
    if (k.at >= 0) {
      if (k.id !== e.pointerId) return;
      if (e.pointerType === "mouse" && e.buttons === 0)
        return letGo.current(false);
      // the hand's speed, smoothed over a few events, is what a release throws
      const now = performance.now();
      const gap = Math.max(8, now - k.t);
      const keep = approach(0.03, gap / 1000);
      k.vx += (((p.x - k.x) * 1000) / gap - k.vx) * keep;
      k.vy += (((p.y - k.y) * 1000) / gap - k.vy) * keep;
      k.x = p.x;
      k.y = p.y;
      k.t = now;
      run();
      return;
    }
    if (e.pointerType === "touch" || reveal.current < 1) return;
    // the lab's figure watches its own stage; the mascot watches the page
    if (!mascot && !p.inside) return;
    const x = p.rx;
    const y = p.ry;
    const nx = r.x[NECK];
    const ny = r.y[NECK];
    const room = (mascot ? 520 : 260) * r.u;
    const dist = Math.hypot(x - nx, y - ny);
    target.current = { x, y, a: clamp(1.4 - dist / room, 0, 1) };

    // a pointer that comes past fast makes it flinch and hop back
    const now = performance.now();
    const q = pointer.current;
    const gap = Math.max(8, now - q.t);
    const v = Math.hypot(x - q.x, y - q.y) / (gap / 1000) / r.u;
    pointer.current = { x, y, t: now };
    if (
      !reducedRef.current &&
      v > FLINCH_SPEED &&
      dist < 110 * r.u &&
      mode.current === "stand" &&
      act.current.sit < 0.3 &&
      flinch.current.t === 0
    ) {
      const dir = Math.sign(nx - x) || 1;
      flinch.current = { t: 0.4, dir };
      anchorGoal.current = anchor.current + dir * 7 * r.u;
    }
    setCursor(
      p.inside && nearest(r, x, y).distance <= GRAB.mouse * nib(r.u)
        ? "grab"
        : "none",
    );
    run();
  };

  /* ---------------------------------------------------------- size, view */

  // biome-ignore lint/correctness/useExhaustiveDependencies: paint and run read refs, set up once
  useEffect(() => {
    const el = mascot ? document.documentElement : stage.current;
    const c = canvas.current;
    if (!el || !c) return;

    const css = getComputedStyle(document.documentElement);
    const read = (name: string, fallback: string) =>
      css.getPropertyValue(name).trim() || fallback;
    ink.current = {
      primary: read("--color-text-primary", ink.current.primary),
      muted: read("--color-text-muted", ink.current.muted),
      rule: read("--color-stroke-strong", ink.current.rule),
    };

    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (mascot) {
        // the canvas is the window; the world is the page, measured every frame
        size.current = { w: window.innerWidth, h: window.innerHeight, dpr };
        c.width = Math.round(window.innerWidth * dpr);
        c.height = Math.round(window.innerHeight * dpr);
        if (rig.current) {
          measure(rig.current);
          run();
          return;
        }
      }
      const box = mascot
        ? {
            width: document.documentElement.clientWidth,
            height: document.documentElement.scrollHeight,
          }
        : el.getBoundingClientRect();
      const { width, height } = box;
      if (!width || !height) return;
      if (!mascot) {
        size.current = { w: width, h: height, dpr };
        c.width = Math.round(width * dpr);
        c.height = Math.round(height * dpr);
        world.current = { w: width, h: height, sx: 0, sy: 0 };
      }
      // the lab's floor is drawn; the mascot's is the page's foot, and it is placed on the rule when it appears
      const ground = mascot ? height - 1 : height * 0.84;
      // the lab's figure is about a third of its stage; the mascot is a fixed 48px tall
      const u = mascot
        ? 48 / HEIGHT
        : Math.min((ground * 0.36) / HEIGHT, width / 560);
      rig.current = makeRig(width, height, u, ground);
      const home = mascot ? width * 0.86 : width / 2;
      // the rig is built at the middle, so it is moved to where it stands
      const off = home - width / 2;
      for (let i = 0; i < rig.current.x.length; i++) {
        rig.current.x[i] += off;
        rig.current.px[i] += off;
      }
      anchor.current = home;
      anchorGoal.current = home;
      mode.current = "stand";
      weight.current = 1;
      hand.current.at = -1;
      act.current = { ...REST_ACT };
      goal.current = { sit: 0, droop: 0, crouch: 0 };
      target.current = { x: home, y: ground - HEIGHT * u, a: 0 };
      look.current = { ...target.current };
      paint(0);
      run();
    };
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(mascot ? document.body : el);
    window.addEventListener("resize", fit);

    // the mascot is on whatever part of the page is showing, so it is always in view
    const view = new IntersectionObserver(([entry]) => {
      visible.current = mascot || entry.isIntersecting;
      if (visible.current) run();
    });
    view.observe(mascot ? c : el);

    // the lab listens on its stage; the mascot's canvas takes no pointer, so it listens on the page
    const listen: HTMLElement | Window = mascot ? window : el;
    const down = (e: Event) => {
      const pe = e as PointerEvent;
      if (grab.current(pe)) {
        pe.preventDefault();
        if (!mascot) el.setPointerCapture(pe.pointerId);
      }
    };
    const move = (e: Event) => hover.current(e as PointerEvent);
    const leave = () => {
      if (hand.current.at >= 0) return;
      target.current = { ...target.current, a: 0 };
      setCursor("none");
      run();
    };
    const release = (e: PointerEvent) => {
      if (hand.current.id === e.pointerId)
        letGo.current(e.type === "pointerup");
    };
    const cut = () => letGo.current(false);
    // a touch that lands on the figure is a grab, not the start of a scroll
    const touch = (e: TouchEvent) => {
      const r = rig.current;
      const t = e.touches[0];
      if (!r || !t) return;
      const p = local(t);
      if (
        reveal.current >= 1 &&
        p.inside &&
        nearest(r, p.x, p.y).distance <= GRAB.touch * nib(r.u)
      )
        e.preventDefault();
    };
    listen.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    if (!mascot) el.addEventListener("pointerleave", leave);
    else document.addEventListener("pointerleave", leave);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", cut);
    listen.addEventListener("touchstart", touch as EventListener, {
      passive: false,
    });

    return () => {
      resize.disconnect();
      view.disconnect();
      window.removeEventListener("resize", fit);
      listen.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      document.removeEventListener("pointerleave", leave);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", cut);
      listen.removeEventListener("touchstart", touch as EventListener);
      if (mascot) delete document.documentElement.dataset.mascot;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [host]);

  /*
   * The mascot appears: it is put on the rule, at its right end, and draws itself
   * in. Before this it is not there at all, and nothing about it answers a pointer.
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: reads refs, runs when `show` turns on
  useEffect(() => {
    const r = rig.current;
    if (!mascot || !show || !r || reveal.current >= 0) return;
    measure(r);
    const sl = r.slab;
    if (!sl) return;
    onSlab.current = true;
    r.ground = sl.y;
    const home = sl.x0 + (sl.x1 - sl.x0) * 0.86;
    anchor.current = home;
    anchorGoal.current = home;
    pose(r, home, clock.current, look.current, true, act.current);
    r.x.set(r.tx);
    r.y.set(r.ty);
    r.px.set(r.tx);
    r.py.set(r.ty);
    target.current = { x: home, y: sl.y - HEIGHT * r.u, a: 0 };
    look.current = { ...target.current };
    reveal.current = 0;
    run();
  }, [show, host]);

  // the mascot's canvas lives in the body, out of the page's stacking and filters
  useEffect(() => {
    if (mascot) setHost(document.body);
  }, [mascot]);

  /* ------------------------------------------------------------- keyboard */

  const key = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const r = rig.current;
    if (!r || hand.current.at >= 0) return;
    if (e.key === "Enter" || e.key === " ") {
      // a toss: every point gets the same kick up, and the figure lets go of its pose
      e.preventDefault();
      armFigure();
      if (reducedRef.current) return;
      playWhoosh(0.55);
      const kick = 900 * r.u;
      const side = (Math.random() - 0.5) * 260 * r.u;
      for (let i = 0; i < r.x.length; i++) {
        r.px[i] = r.x[i] - side * DT;
        r.py[i] = r.y[i] + kick * DT;
      }
      mode.current = "fall";
      airborne.current = true;
      since.current = 0;
      idle.current.t = 0;
      run();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const dir = e.key === "ArrowLeft" ? -1 : 1;
      target.current = { x: r.x[NECK] + dir * 120 * r.u, y: r.y[HEAD], a: 1 };
      keyLook.current = 1.2;
      run();
    }
  };

  /* --------------------------------------------------------------- render */

  if (mascot) {
    if (!host) return null;
    return createPortal(
      <canvas
        ref={canvas}
        className="pointer-events-none fixed inset-0 z-40 size-full select-none"
      />,
      host,
    );
  }

  return (
    <div
      ref={stage}
      data-cursor="none"
      className={cn(
        "relative aspect-8/5 min-h-78 w-full min-w-0 touch-pan-y select-none overflow-hidden rounded-lg bg-surface",
        "data-[cursor=grab]:cursor-grab data-[cursor=held]:cursor-grabbing",
      )}
    >
      <canvas
        ref={canvas}
        className="pointer-events-none absolute inset-0 size-full"
      />
      <button
        type="button"
        onKeyDown={key}
        onBlur={() => {
          if (keyLook.current > 0) target.current = { ...target.current, a: 0 };
        }}
        aria-label="Stick figure"
        aria-describedby="stick-figure-how"
        className="pointer-events-none absolute inset-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/15 focus-visible:ring-inset"
      />
      <span id="stick-figure-how" className="sr-only">
        Press Enter or Space to toss it. Use the left and right arrow keys to
        make it look.
      </span>
      <div className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-stroke ring-inset" />
    </div>
  );
}
