"use client";

import { animate, motion, useReducedMotion } from "motion/react";
import {
  type MouseEvent as ReactMouseEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { TextMorph } from "torph/react";
import {
  type Pill,
  paintGlow,
  type RGB,
  ROUGH,
  ramp,
  type Wave,
} from "./dither";
import {
  arrowPath,
  branchPath,
  crossPath,
  DOTS,
  GLYPHS,
  type Glyph,
  LINE,
  lerp,
  R,
  type State,
  stemPath,
} from "./glyph";

/*
 * A pull request's status pill that walks the lifecycle on each click:
 * draft, ready for review, closed, reopened, merged, and a new draft. The
 * glyph is one drawing whose parts move between states (see `glyph.ts`), the
 * label morphs letter by letter, and the pill's width follows the label.
 *
 * The pill's glow is dithered (see `dither.ts`). A click sends the new hue
 * out from where it landed in uneven patches, a fresh pattern each time, and
 * the glow takes it cell by cell with a faint flash as each cell turns. The pill itself stays a flat fill and fades to its new
 * hue.
 *
 * **The glow is painted from refs.** One frame loop runs while a wave,
 * a hover or a change of width is in flight, and stops when all three have
 * settled.
 */

/**
 * The status hues, scoped to this lab. The same meaning GitHub gives each
 * state, in values of our own, each one 5:1 or more under white text.
 */
const HUE: Record<State, RGB> = {
  draft: [93, 101, 112],
  open: [29, 127, 67],
  closed: [201, 58, 58],
  merged: [124, 75, 214],
};

const STEPS: readonly { state: State; label: string; next: string }[] = [
  { state: "draft", label: "Draft", next: "ready for review" },
  { state: "open", label: "Open", next: "close pull request" },
  { state: "closed", label: "Closed", next: "reopen pull request" },
  { state: "open", label: "Open", next: "merge pull request" },
  { state: "merged", label: "Merged", next: "start a new draft" },
];

/** one spring moves the whole glyph, so every part arrives together */
const SPRING = { type: "spring", stiffness: 380, damping: 30 } as const;
const MORPH = { duration: 320, ease: "cubic-bezier(0.22, 1, 0.36, 1)" };
const PRESS = { duration: 0.12, ease: [0.22, 1, 0.36, 1] } as const;
/**
 * The key's depth, in white and black at low alpha so it reads on every hue:
 * a shine down the face's top half, a lit top edge and a shaded bottom edge
 * on the face, and a soft drop under the bezel. The key sits in a bezel of
 * its own hue, deep, whose edge is a hairline of the hue.
 */
const SHINE =
  "linear-gradient(to bottom, rgb(255 255 255 / 0.18), rgb(255 255 255 / 0) 55%)";
const EDGE =
  "inset 0 1px 0 rgb(255 255 255 / 0.3), inset 0 -1px 0 rgb(0 0 0 / 0.18)";
const DROP = "0 3px 6px rgb(0 0 0 / 0.55)";
/** how far the base sits under the face, and how far a press sinks it (px) */
const DEPTH = 3;
/** the bezel round the key, `-inset-0.5` on this scale (px) */
const BEZEL = 1.6;
/** the focus ring's offset, `-inset-1.5` on this scale (px) */
const FOCUS = 4.8;
const PRESS_DEPTH = 2;
/** the hue with a share of black in it: 0.62 for the base, 0.3 for the bezel */
const shade = (c: RGB, k = 0.62): RGB => [c[0] * k, c[1] * k, c[2] * k];
/** the white text and glyph, pinned since the pill's fill is a fixed hue */
const INK = "#ffffff";

/** a glow cell (css px), rounded to whole device pixels */
const CELL = 3;
/** how long the ripple takes to run out (ms), and how far past the pill it goes (px) */
const WAVE_MS = 640;
const SPREAD = 72;
/** how far the glow reaches past the pill's edge, as an e-folding length (px) */
const FALL = 15;
/** the glow's strength at rest and under the pointer */
const STRENGTH = { rest: 0.8, hover: 1 };
/** the loop keeps running this long after a change, for the label's width (ms) */
const SETTLE = 420;

const css = (c: RGB, a = 1) => `rgb(${c[0]} ${c[1]} ${c[2]} / ${a})`;

const easeOut = (t: number) => 1 - (1 - t) ** 3;

function rgb(css: string): RGB {
  const [r = 0, g = 0, b = 0] = css.match(/[\d.]+/g)?.map(Number) ?? [];
  return [r, g, b];
}

/** a pixel buffer at cell resolution, and the canvas it is scaled up into */
function sized(
  canvas: HTMLCanvasElement,
  cols: number,
  rows: number,
  dev: number,
  cell: number,
) {
  if (canvas.width !== cols * dev || canvas.height !== rows * dev) {
    canvas.width = cols * dev;
    canvas.height = rows * dev;
    canvas.style.width = `${cols * cell}px`;
    canvas.style.height = `${rows * cell}px`;
  }
}

export default function PrStatus() {
  const [at, setAt] = useState(0);
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  const step = STEPS[at];
  const down = pressed && !reduced ? PRESS_DEPTH : 0;

  const stage = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  /** where the next wave starts, in stage px, or the pill's centre if unset */
  const origin = useRef<{ x: number; y: number } | null>(null);
  const live = useRef({
    from: STEPS[0].state,
    to: STEPS[0].state,
    wave: { x: 0, y: 0, r: Number.POSITIVE_INFINITY, t: 1, seed: 0 } as Wave,
    start: 0,
    reach: 0,
    until: 0,
    hover: false,
    strength: STRENGTH.rest,
    kick: () => {},
  });

  useEffect(() => {
    const st = stage.current;
    const gc = glow.current;
    const b = button.current;
    if (!st || !gc || !b) return;
    const s = live.current;
    const ground = rgb(getComputedStyle(st).backgroundColor);
    const ramps = Object.fromEntries(
      (Object.keys(HUE) as State[]).map((k) => [k, ramp(HUE[k], ground)]),
    ) as Record<State, RGB[]>;
    const gBuf = document.createElement("canvas");
    const gx = gc.getContext("2d");
    const gbx = gBuf.getContext("2d");
    if (!gx || !gbx) return;

    let raf = 0;
    const paint = (now: number) => {
      const sr = st.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      const pill: Pill = {
        cx: br.left - sr.left + br.width / 2,
        cy: br.top - sr.top + br.height / 2,
        hw: br.width / 2,
        hh: br.height / 2,
      };
      const w = s.wave;
      if (w.t < 1) {
        w.t = Math.min(1, (now - s.start) / WAVE_MS);
        // once it has run, every cell is past it, even a stray lit one
        // beyond the reach
        w.r =
          w.t < 1
            ? -ROUGH + (s.reach + ROUGH) * easeOut(w.t)
            : Number.POSITIVE_INFINITY;
      }
      const goal = s.hover ? STRENGTH.hover : STRENGTH.rest;
      s.strength += (goal - s.strength) * 0.16;
      if (Math.abs(goal - s.strength) < 0.003) s.strength = goal;

      const dpr = window.devicePixelRatio || 1;
      const gDev = Math.max(1, Math.round(CELL * dpr));
      const gCell = gDev / dpr;
      const cols = Math.ceil(sr.width / gCell);
      const rows = Math.ceil(sr.height / gCell);
      sized(gc, cols, rows, gDev, gCell);
      gBuf.width = cols;
      gBuf.height = rows;
      const gImg = gbx.createImageData(cols, rows);
      paintGlow(
        gImg,
        gCell,
        pill,
        w,
        ramps[s.from],
        ramps[s.to],
        s.strength,
        FALL,
      );
      gbx.putImageData(gImg, 0, 0);
      gx.imageSmoothingEnabled = false;
      gx.clearRect(0, 0, gc.width, gc.height);
      gx.drawImage(gBuf, 0, 0, gc.width, gc.height);

      const busy = w.t < 1 || s.strength !== goal || now < s.until;
      raf = busy ? requestAnimationFrame(paint) : 0;
    };
    s.kick = () => {
      s.until = performance.now() + SETTLE;
      if (!raf) raf = requestAnimationFrame(paint);
    };
    s.kick();
    const ro = new ResizeObserver(() => s.kick());
    ro.observe(st);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      s.kick = () => {};
    };
  }, []);

  // a new state sends a wave from where the click landed
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const st = stage.current;
    const b = button.current;
    if (!st || !b) return;
    const s = live.current;
    const sr = st.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    const o = origin.current ?? {
      x: br.left - sr.left + br.width / 2,
      y: br.top - sr.top + br.height / 2,
    };
    origin.current = null;
    s.from = s.to;
    s.to = step.state;
    // the ripple runs just past the glow, not across the stage
    const px = br.left - sr.left;
    const py = br.top - sr.top;
    s.reach =
      Math.max(
        Math.hypot(px - o.x, py - o.y),
        Math.hypot(px + br.width - o.x, py - o.y),
        Math.hypot(px - o.x, py + br.height - o.y),
        Math.hypot(px + br.width - o.x, py + br.height - o.y),
      ) +
      SPREAD +
      ROUGH;
    const seed = Math.floor(Math.random() * 1e6);
    s.wave = reduced
      ? { x: o.x, y: o.y, r: Number.POSITIVE_INFINITY, t: 1, seed }
      : { x: o.x, y: o.y, r: -ROUGH, t: 0, seed };
    s.start = performance.now();
    s.kick();
  }, [step.state, reduced]);

  const press = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const st = stage.current;
    // a keyboard press has no point, and starts from the pill's centre
    if (st && e.detail > 0) {
      const sr = st.getBoundingClientRect();
      origin.current = { x: e.clientX - sr.left, y: e.clientY - sr.top };
    }
    setAt((i) => (i + 1) % STEPS.length);
  };

  const hover = (on: boolean) => {
    live.current.hover = on;
    live.current.kick();
  };

  return (
    <div
      ref={stage}
      className="relative aspect-8/5 w-full overflow-hidden bg-inverse-bg"
    >
      <canvas
        ref={glow}
        className="pointer-events-none absolute top-0 left-0 [image-rendering:pixelated]"
      />
      <div className="relative flex size-full items-center justify-center">
        <button
          ref={button}
          type="button"
          onClick={press}
          onPointerEnter={() => hover(true)}
          onPointerLeave={() => {
            hover(false);
            setPressed(false);
          }}
          onPointerDown={() => setPressed(true)}
          onPointerUp={() => setPressed(false)}
          onPointerCancel={() => setPressed(false)}
          aria-label={`${step.label}. Click to ${step.next}`}
          style={{ color: INK }}
          // whole pixels on this scale (its step is 3.2px): a 28px pill, a 14px
          // glyph and a 16px line put the glyph and the text on whole pixel
          // rows. at 28.8px the label landed on half pixels and Chrome rounded it.
          // 10px on the right balances the ink: the glyph's ink starts 0.9px
          // inside its box and the letters end inside theirs
          className="relative flex h-[28px] cursor-pointer select-none items-center gap-1.5 rounded-full pr-[10px] pl-3 font-semibold text-action group focus-visible:outline-none"
        >
          {/* a key in a bezel. the base is the hue a step darker and
              sits DEPTH px lower, so the face has a side under it. a press
              moves the face and its content down onto the base by whole
              pixels, so the text stays sharp. nothing scales: a click lands
              while a press is easing back, and torph measured a scaled label
              in scaled px, so the text drifted a pixel through the morph */}
          {/* the focus ring, in the state's hue. the shared one is white at
              30%, which read as a flat grey band round a coloured key */}
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-x-1.5 -top-1.5 rounded-full border-2 opacity-0 transition-opacity duration-150 group-focus-visible:opacity-100"
            style={{ bottom: -DEPTH - FOCUS }}
            initial={false}
            animate={{ borderColor: css(HUE[step.state], 0.9) }}
            transition={{ duration: reduced ? 0 : 0.24 }}
          />
          <motion.span
            aria-hidden="true"
            className="absolute -inset-x-0.5 -top-0.5 rounded-full outline"
            style={{ bottom: -DEPTH - BEZEL, boxShadow: DROP }}
            initial={false}
            animate={{
              backgroundColor: css(shade(HUE[step.state], 0.3)),
              outlineColor: css(HUE[step.state], 0.75),
            }}
            transition={{ duration: reduced ? 0 : 0.24 }}
          />
          <motion.span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 rounded-full"
            style={{ bottom: -DEPTH }}
            initial={false}
            animate={{ backgroundColor: css(shade(HUE[step.state])) }}
            transition={{ duration: reduced ? 0 : 0.24 }}
          />
          <motion.span
            aria-hidden="true"
            className="absolute inset-0 rounded-full"
            style={{ backgroundImage: SHINE, boxShadow: EDGE }}
            initial={false}
            animate={{
              backgroundColor: css(HUE[step.state]),
              y: down,
            }}
            transition={{
              backgroundColor: { duration: reduced ? 0 : 0.24 },
              y: PRESS,
            }}
          />
          <motion.span
            className="relative flex items-center gap-1.5"
            initial={false}
            animate={{ y: down }}
            transition={PRESS}
          >
            <PrGlyph state={step.state} reduced={!!reduced} />
            {/* one line, so the height never needs to move. torph animates
                it with the width, from a measured value */}
            <TextMorph
              duration={MORPH.duration}
              ease={MORPH.ease}
              respectReducedMotion
              className="h-auto! leading-5"
            >
              {step.label}
            </TextMorph>
          </motion.span>
        </button>
      </div>
    </div>
  );
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * The glyph, painted from refs. A change of state tweens one number from 0
 * to 1 on a spring and repaints every part from it, from wherever the glyph
 * is now, so a click mid-morph picks up from the shape on screen. One clock
 * for every part: the shapes and the fades cannot drift apart.
 */
function PrGlyph({ state, reduced }: { state: State; reduced: boolean }) {
  const now = useRef<Glyph>(GLYPHS[state]);
  const stem = useRef<SVGPathElement>(null);
  const solid = useRef<SVGPathElement>(null);
  const dotted = useRef<SVGPathElement>(null);
  const arrow = useRef<SVGPathElement>(null);
  const cross = useRef<SVGPathElement>(null);
  const nodes = useRef<(SVGCircleElement | null)[]>([]);

  useEffect(() => {
    const paint = (g: Glyph) => {
      now.current = g;
      const dots = clamp01(g.dots);
      const branch = branchPath(g);
      stem.current?.setAttribute("d", stemPath(g));
      solid.current?.setAttribute("d", branch);
      solid.current?.setAttribute("opacity", String(1 - dots));
      dotted.current?.setAttribute("d", branch);
      dotted.current?.setAttribute("opacity", String(dots));
      // a hidden part thins to nothing as it collapses, or its round caps
      // would leave a dot where it went
      for (const [el, d, on] of [
        [arrow.current, arrowPath(g), clamp01(g.arrowOn)],
        [cross.current, crossPath(g), clamp01(g.crossOn)],
      ] as const) {
        el?.setAttribute("d", d);
        el?.setAttribute("stroke-width", String(LINE * on));
        el?.setAttribute("opacity", String(on));
      }
      for (const [i, p] of [g.a, g.b, g.c].entries()) {
        nodes.current[i]?.setAttribute("cx", String(p[0]));
        nodes.current[i]?.setAttribute("cy", String(p[1]));
      }
    };
    const from = now.current;
    const to = GLYPHS[state];
    if (reduced) {
      paint(to);
      return;
    }
    const run = animate(0, 1, {
      ...SPRING,
      onUpdate: (t) => paint(lerp(from, to, t)),
    });
    return () => run.stop();
  }, [state, reduced]);

  // the first paint only. after it the effect owns every attribute, and these
  // props never change, so React never writes over a frame of the tween
  const [g] = useState(() => GLYPHS[state]);
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-[14px] shrink-0 overflow-visible"
      fill="none"
      stroke="currentColor"
      strokeWidth={LINE}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path ref={stem} d={stemPath(g)} />
      <path ref={solid} d={branchPath(g)} opacity={1 - g.dots} />
      <path
        ref={dotted}
        d={branchPath(g)}
        opacity={g.dots}
        strokeDasharray={DOTS}
      />
      <path
        ref={arrow}
        d={arrowPath(g)}
        strokeWidth={LINE * g.arrowOn}
        opacity={g.arrowOn}
      />
      <path
        ref={cross}
        d={crossPath(g)}
        strokeWidth={LINE * g.crossOn}
        opacity={g.crossOn}
      />
      {[g.a, g.b, g.c].map((p, i) => (
        <circle
          // biome-ignore lint/suspicious/noArrayIndexKey: the three nodes never reorder
          key={i}
          ref={(el) => {
            nodes.current[i] = el;
          }}
          cx={p[0]}
          cy={p[1]}
          r={R}
        />
      ))}
    </svg>
  );
}
