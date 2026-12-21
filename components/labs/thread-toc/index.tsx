"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  advance,
  aim,
  createCrest,
  createThread,
  offsetAt,
  POINTS,
  settled,
  shape,
  slide,
  snap,
} from "./thread";

/* ─────────────────────────────────────────────────────────
 * THREAD CONTENTS
 *
 *   rest      a straight thread running down the stage
 *   current   that section's curve bows out toward its title
 *   pick      the lift travels to the new section as a wave, sagging
 *             mid-trip with a trough dragged behind it
 *   scrub     grab the dot and slide it along, and it settles on the
 *             nearest section when it is let go
 * ───────────────────────────────────────────────────────── */

const SECTIONS = ["Intro", "The thread", "Segments", "The wave", "Settling"];
const COUNT = SECTIONS.length;
/** the thread's ends, as a share of the stage's height */
const EDGE = 0.1;
/** the thread sits this far left of the stage's middle, so it and the titles centre together */
const RAIL = 70;
/** how far the crest bows out, at most, and the gap from it to the titles */
const LIFT = 40;
const GAP = 18;
/** the beam's half width, in sections: solid over the crest, gone by its feet */
const BEAM = 0.9;
/** a gaussian-ish falloff, so the ink eases into the grey rather than stopping */
const FALLOFF: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.14, 0.08],
  [0.28, 0.42],
  [0.4, 0.9],
  [0.5, 1],
  [0.6, 0.9],
  [0.72, 0.42],
  [0.86, 0.08],
  [1, 0],
];
/** how close a press has to land to take the dot, for a mouse and a finger */
const DOT_REACH = { mouse: 14, touch: 24 };
/** the frame step is capped, so a stalled tab does not fling the string */
const MAX_DT = 1 / 30;

interface Geometry {
  /** the thread's x, and where it starts and how long it runs down */
  rail: number;
  y0: number;
  len: number;
}

export default function ThreadToc() {
  const reduce = useReducedMotion() ?? false;
  const [current, setCurrent] = useState(0);

  const stage = useRef<HTMLDivElement>(null);
  const line = useRef<SVGPathElement>(null);
  const ink = useRef<SVGPathElement>(null);
  const beam = useRef<SVGLinearGradientElement>(null);
  const anchor = useRef<SVGCircleElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const thread = useRef(createThread());
  const crest = useRef(createCrest(0));
  const geo = useRef<Geometry | null>(null);
  const currentRef = useRef(0);
  const reduceRef = useRef(reduce);
  const raf = useRef(0);
  const last = useRef(0);
  /** the pointer holding the dot */
  const grip = useRef<number | null>(null);
  /** the click a drag ends on belongs to the drag */
  const swallow = useRef(false);

  reduceRef.current = reduce;
  currentRef.current = current;

  function draw() {
    const g = geo.current;
    if (!g) return;
    const { y } = thread.current;
    const px = (k: number) => g.rail + y[k];
    const py = (k: number) => g.y0 + (k / (POINTS - 1)) * g.len;

    // a quadratic through the midpoints, so the sampled thread draws smooth
    let d = `M${px(0)} ${py(0)}`;
    for (let k = 1; k < POINTS - 1; k++) {
      const mx = (px(k) + px(k + 1)) / 2;
      const my = (py(k) + py(k + 1)) / 2;
      d += ` Q${px(k)} ${py(k)} ${mx} ${my}`;
    }
    d += ` L${px(POINTS - 1)} ${py(POINTS - 1)}`;
    line.current?.setAttribute("d", d);
    ink.current?.setAttribute("d", d);

    const seg = g.len / COUNT;
    const at = crest.current.at;
    // the beam reaches past the section on both sides and fades out there
    const mid = g.y0 + at * seg;
    beam.current?.setAttribute("y1", `${mid - seg * BEAM}`);
    beam.current?.setAttribute("y2", `${mid + seg * BEAM}`);

    const u = at / COUNT;
    anchor.current?.setAttribute(
      "cx",
      `${g.rail + offsetAt(thread.current, u)}`,
    );
    anchor.current?.setAttribute("cy", `${g.y0 + u * g.len}`);
  }

  function frame(now: number) {
    const g = geo.current;
    if (!g) {
      raf.current = 0;
      return;
    }
    const dt = Math.min(MAX_DT, (now - last.current) / 1000);
    last.current = now;
    shape(thread.current, crest.current, COUNT, LIFT);
    if (reduceRef.current) snap(thread.current, crest.current);
    else advance(thread.current, crest.current, dt, g.len);
    draw();
    raf.current = settled(thread.current, crest.current)
      ? 0
      : requestAnimationFrame(frame);
  }

  function kick() {
    if (raf.current) return;
    last.current = performance.now();
    raf.current = requestAnimationFrame(frame);
  }

  function pick(i: number) {
    if (i === currentRef.current) return;
    aim(crest.current, i);
    setCurrent(i);
    kick();
  }

  // the stage's size sets every length, and a resize lands the thread at rest
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured once, the refs carry the rest
  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const measure = () => {
      const { width, height } = node.getBoundingClientRect();
      geo.current = {
        rail: width / 2 - RAIL,
        y0: height * EDGE,
        len: height * (1 - 2 * EDGE),
      };
      shape(thread.current, crest.current, COUNT, LIFT);
      snap(thread.current, crest.current);
      draw();
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, []);

  // The drag is bound to the stage node: the dot is drawn in the SVG rather
  // than being an element, and a touch on it has to be kept from the page's
  // scroll with a listener that is not passive.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the handlers read refs only
  useEffect(() => {
    const node = stage.current;
    if (!node) return;

    /** the pointer in stage px */
    const locate = (event: { clientX: number; clientY: number }) => {
      const rect = node.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    /** whether a point is on the dot */
    const onDot = (x: number, y: number, touch: boolean) => {
      const g = geo.current;
      if (!g) return false;
      const at = crest.current.at / COUNT;
      const dotX = g.rail + offsetAt(thread.current, at);
      const dotY = g.y0 + at * g.len;
      const reach = touch ? DOT_REACH.touch : DOT_REACH.mouse;
      return Math.hypot(x - dotX, y - dotY) < reach;
    };

    const setCursor = (value: string | null) => {
      if (value) node.dataset.cursor = value;
      else delete node.dataset.cursor;
    };

    const down = (event: PointerEvent) => {
      if (event.button !== 0 || grip.current !== null) return;
      const { x, y } = locate(event);
      if (!onDot(x, y, event.pointerType === "touch")) return;
      event.preventDefault();
      node.setPointerCapture(event.pointerId);
      grip.current = event.pointerId;
      swallow.current = true;
      setCursor("grabbing");
      kick();
    };

    const move = (event: PointerEvent) => {
      const g = geo.current;
      if (!g) return;
      const { x, y } = locate(event);
      if (grip.current === null) {
        if (event.pointerType !== "touch") {
          setCursor(onDot(x, y, false) ? "grab" : null);
        }
        return;
      }
      if (event.pointerId !== grip.current) return;
      const at = Math.min(
        COUNT - 0.5,
        Math.max(0.5, ((y - g.y0) / g.len) * COUNT),
      );
      slide(crest.current, at);
      const nearest = Math.round(at - 0.5);
      if (nearest !== currentRef.current) setCurrent(nearest);
      kick();
    };

    const up = (event: PointerEvent) => {
      if (grip.current === null || event.pointerId !== grip.current) return;
      grip.current = null;
      const nearest = Math.min(
        COUNT - 1,
        // the hand's place, not the crest's, which is still catching up
        Math.max(0, Math.round(crest.current.to - 0.5)),
      );
      aim(crest.current, nearest);
      if (nearest !== currentRef.current) setCurrent(nearest);
      const { x, y } = locate(event);
      setCursor(
        event.pointerType !== "touch" && onDot(x, y, false) ? "grab" : null,
      );
      kick();
    };

    const leave = () => {
      if (grip.current === null) setCursor(null);
    };

    // a finger that lands on the dot is the drag, not a scroll
    const touch = (event: TouchEvent) => {
      const t = event.touches[0];
      if (!t) return;
      const { x, y } = locate(t);
      if (onDot(x, y, true)) event.preventDefault();
    };

    node.addEventListener("pointerdown", down);
    node.addEventListener("pointermove", move);
    node.addEventListener("pointerup", up);
    node.addEventListener("pointercancel", up);
    node.addEventListener("pointerleave", leave);
    node.addEventListener("touchstart", touch, { passive: false });
    return () => {
      node.removeEventListener("pointerdown", down);
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", up);
      node.removeEventListener("pointercancel", up);
      node.removeEventListener("pointerleave", leave);
      node.removeEventListener("touchstart", touch);
    };
  }, []);

  function onKey(event: React.KeyboardEvent, i: number) {
    const step =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const next = Math.min(COUNT - 1, Math.max(0, i + step));
    buttons.current[next]?.focus();
    pick(next);
  }

  return (
    <div
      ref={stage}
      className={cn(
        "relative aspect-8/5 min-h-78 w-full touch-pan-y select-none overflow-hidden rounded-lg bg-fill",
        // the buttons declare their own cursor, so the descendant rule is what wins over them
        "data-[cursor=grab]:cursor-grab data-[cursor=grab]:[&_*]:cursor-grab",
        "data-[cursor=grabbing]:cursor-grabbing data-[cursor=grabbing]:[&_*]:cursor-grabbing",
      )}
    >
      <svg aria-hidden="true" className="absolute inset-0 size-full">
        <defs>
          <linearGradient
            ref={beam}
            id="thread-toc-beam"
            gradientUnits="userSpaceOnUse"
            x1="0"
            x2="0"
          >
            {FALLOFF.map(([offset, opacity]) => (
              <stop
                key={offset}
                offset={offset}
                stopColor="white"
                stopOpacity={opacity}
              />
            ))}
          </linearGradient>
          <mask id="thread-toc-mask">
            <rect width="100%" height="100%" fill="url(#thread-toc-beam)" />
          </mask>
        </defs>
        <path
          ref={line}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          className="text-text-muted"
        />
        <path
          ref={ink}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          mask="url(#thread-toc-mask)"
          className="text-text-primary"
        />
        <circle
          ref={anchor}
          r={5}
          strokeWidth={3}
          className="fill-text-primary stroke-fill"
        />
      </svg>

      {/* each row spans its section of the thread, from just left of it to past the title */}
      <ol
        className="absolute flex w-56 flex-col"
        style={{
          top: `${EDGE * 100}%`,
          bottom: `${EDGE * 100}%`,
          left: `calc(50% - ${RAIL + GAP}px)`,
        }}
      >
        {SECTIONS.map((title, i) => (
          <li key={title} className="w-full flex-1">
            <button
              ref={(node) => {
                buttons.current[i] = node;
              }}
              type="button"
              aria-current={i === current ? "step" : undefined}
              tabIndex={i === current ? 0 : -1}
              onClick={() => {
                if (swallow.current) {
                  swallow.current = false;
                  return;
                }
                pick(i);
              }}
              onPointerDown={() => {
                swallow.current = false;
              }}
              onKeyDown={(event) => onKey(event, i)}
              className="group flex size-full cursor-pointer items-center rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/15 focus-visible:ring-inset"
              style={{ paddingLeft: GAP + LIFT + GAP }}
            >
              <span
                className={cn(
                  "text-action transition-colors duration-200",
                  i === current
                    ? "text-text-primary"
                    : "text-text-muted group-hover:text-text-secondary",
                )}
              >
                {title}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <div className="pointer-events-none absolute inset-0 rounded-lg ring-1 ring-stroke ring-inset" />
    </div>
  );
}
