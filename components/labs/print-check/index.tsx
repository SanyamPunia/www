"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  CHECK_LENGTH,
  CHECK_PATH,
  DASHES,
  RING_PATH,
  SIZE,
  STROKE,
} from "./print";
import { DONE_AT, END, type Frame, frame, rewind } from "./timeline";

/*
 * The print on a purchase sheet. Touch it and the ridges are read red, shrink
 * to dots and leave the ring round them, a gap runs round the ring while the
 * purchase goes through, then closes as a check draws in and the ring turns
 * blue. Touch it again and the same timeline runs back to the print. Either way can be caught part way and turned round.
 *
 * `timeline.ts` gives every value at a time, and this file moves that time and
 * writes the values to the paths. Nothing renders per frame: the label is the
 * only state, and it changes once a beat.
 */

/**
 * The sheet's inks: the red of a print, and the blue a finished purchase
 * turns. They are the object's colours, so they are scoped here.
 */
const RED = "#f6304f";
const BLUE = "#0a7aff";
/** the print at rest is the red, faint */
const REST = 0.45;

type Stage = "rest" | "processing" | "done";

const COPY: Record<Stage, string> = {
  rest: "Touch to install",
  processing: "Processing",
  done: "Done",
};

export default function PrintCheck() {
  const reduce = useReducedMotion() ?? false;
  const statusId = useId();
  const [stage, setStage] = useState<Stage>("rest");

  const reds = useRef<(SVGPathElement | null)[]>([]);
  const faint = useRef<SVGGElement>(null);
  const ring = useRef<SVGPathElement>(null);
  const check = useRef<SVGPathElement>(null);
  /** seconds into the timeline, and which way it is running */
  const t = useRef(0);
  const dir = useRef<1 | -1>(-1);
  const last = useRef(0);
  const raf = useRef(0);
  const stageRef = useRef<Stage>("rest");

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  function apply(f: Frame) {
    if (faint.current) faint.current.style.opacity = `${REST * f.rest}`;
    f.ridges.forEach((r, i) => {
      const el = reds.current[i];
      if (!el) return;
      // a zero-length dash with a round cap paints a dot, so it is hidden
      // once it has no length
      el.style.visibility = r.span > 0.05 ? "visible" : "hidden";
      el.style.strokeDasharray = `${r.span} ${DASHES[i].length + 10}`;
      el.style.strokeDashoffset = `${-r.from}`;
    });
    const ink = mix(RED, BLUE, f.blue);
    if (ring.current) {
      const { opacity, gap, at } = f.ring;
      ring.current.style.opacity = `${opacity}`;
      ring.current.style.strokeDasharray = `${360 - gap} ${gap}`;
      // the path starts at three o'clock, so this puts the gap's middle at `at`
      ring.current.style.strokeDashoffset = `${360 - gap / 2 - at}`;
      ring.current.style.stroke = ink;
    }
    if (check.current) {
      check.current.style.visibility = f.check > 0.05 ? "visible" : "hidden";
      check.current.style.strokeDasharray = `${f.check} ${CHECK_LENGTH + 10}`;
      check.current.style.stroke = ink;
    }
  }

  /** the label for where the timeline is, set only when it changes */
  function settle() {
    const next: Stage =
      t.current >= DONE_AT && dir.current > 0
        ? "done"
        : dir.current > 0
          ? "processing"
          : "rest";
    if (next === stageRef.current) return;
    if (next === "done") navigator.vibrate?.(12);
    stageRef.current = next;
    setStage(next);
  }

  function tick(time: number) {
    // a hidden tab or a long frame resumes where it was rather than jumping
    const dt = Math.min((time - last.current) / 1000, 1 / 30);
    last.current = time;
    const forward = dir.current > 0;
    t.current = forward
      ? Math.min(t.current + dt, END)
      : Math.max(t.current - dt * rewind(t.current), 0);
    apply(frame(t.current));
    settle();
    const moving = forward ? t.current < END : t.current > 0;
    raf.current = moving ? requestAnimationFrame(tick) : 0;
  }

  function run(to: 1 | -1) {
    dir.current = to;
    if (reduce) {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      t.current = to > 0 ? END : 0;
      apply(frame(t.current));
      settle();
      return;
    }
    settle();
    if (!raf.current) {
      last.current = performance.now();
      raf.current = requestAnimationFrame(tick);
    }
  }

  /** a touch reads the print, or puts a finished sheet back */
  function touch() {
    if (dir.current > 0 && t.current >= END) run(-1);
    else if (dir.current < 0) {
      navigator.vibrate?.(8);
      run(1);
    }
  }

  const label =
    stage === "done"
      ? "Start over"
      : stage === "processing"
        ? "Processing"
        : "Touch the print to install";

  return (
    <div className="relative grid w-full place-items-center gap-5 py-16">
      <div className="group relative">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="size-36 select-none"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={STROKE}
          aria-hidden="true"
        >
          {/* the outer group is the hover, the inner one the timeline's */}
          <g
            className={cn(
              "opacity-80 transition-opacity duration-200",
              stage === "rest" && "group-hover:opacity-100",
            )}
          >
            <g ref={faint} stroke={RED} style={{ opacity: REST }}>
              {DASHES.map((dash) => (
                <path key={dash.d} d={dash.d} />
              ))}
            </g>
          </g>
          <g stroke={RED}>
            {DASHES.map((dash, i) => (
              <path
                key={dash.d}
                ref={(el) => {
                  reds.current[i] = el;
                }}
                d={dash.d}
                style={{ visibility: "hidden" }}
              />
            ))}
          </g>
          <path
            ref={ring}
            d={RING_PATH}
            pathLength={360}
            style={{ opacity: 0 }}
          />
          <path
            ref={check}
            d={CHECK_PATH}
            strokeWidth={STROKE * 1.5}
            style={{ visibility: "hidden" }}
          />
        </svg>
        <button
          type="button"
          aria-label={label}
          aria-disabled={stage === "processing" || undefined}
          aria-describedby={statusId}
          onPointerDown={(e) => {
            if (e.button === 0) touch();
          }}
          onClick={(e) => {
            // a pointer has already touched on pointerdown, so a click only
            // counts from the keyboard
            if (e.detail === 0) touch();
          }}
          className={cn(
            "absolute -inset-2 touch-manipulation rounded-full select-none [-webkit-touch-callout:none]",
            stage === "processing" ? "cursor-default" : "cursor-pointer",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/15 focus-visible:ring-offset-2",
          )}
        />
      </div>

      <div id={statusId} role="status" className="grid h-6 place-items-center">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={stage}
            initial={reduce ? false : { opacity: 0, filter: "blur(2px)" }}
            animate={{ opacity: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, filter: "blur(2px)" }}
            transition={{ duration: reduce ? 0 : 0.2, ease: "easeOut" }}
            className={cn(
              "text-body",
              stage === "done" ? "text-text-primary" : "text-text-secondary",
            )}
          >
            {COPY[stage]}
          </motion.span>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** two colours `t` of the way from `a` to `b`, mixed in oklch */
function mix(a: string, b: string, t: number): string {
  return `color-mix(in oklch, ${a} ${((1 - t) * 100).toFixed(1)}%, ${b})`;
}
