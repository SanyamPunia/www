"use client";

import { motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { band, blob, petal, seeded, type Tick, ticks } from "@/lib/crayon";
import { cn } from "@/lib/utils";

/* ─────────────────────────────────────────────────────────
 * ANIMATION STORYBOARD  ·  crayon garden
 *
 * Starts once the page's own reveal has settled (1030ms).
 *
 * 1100ms   the sun drops in from above, overshoots, swings back
 * 1250ms   the sunflower grows up out of the bottom edge (1.4s)
 *
 * Every move is a transform, so `MotionProvider`'s reducedMotion="user"
 * skips it and the pieces simply appear.
 * ───────────────────────────────────────────────────────── */

const TIMING = {
  sun: 1.1,
  flower: 1.25,
};

/** fast start, long soft stop */
const SETTLE = [0.16, 1, 0.3, 1] as const;

/** goes too far, swings back */
const DROP = { type: "spring", bounce: 0.45, duration: 1.1 } as const;

/**
 * Hidden until its drop starts, then shown at once. A piece waits at its
 * start position for over a second, and on a short window that position is
 * still on screen, so it hung at the top of an empty page before the copy
 * arrived.
 */
const hold = (delay: number) => ({ duration: 0, delay });

/** a quick spring with a little overshoot, for the hover moves */
const HOT = { type: "spring", bounce: 0.5, duration: 0.6 } as const;

/**
 * Hover state for one piece. The layer ignores the pointer so nothing blocks
 * the page, and each piece takes it back on its painted shapes alone, so
 * hover starts on the drawing and not on the empty part of its box. The
 * handlers sit on the `<svg>`, which still hears `pointerenter` from a hit
 * shape inside it.
 */
const HIT = "[&_path]:pointer-events-auto [&_line]:pointer-events-auto";

function useHot() {
  const [hot, setHot] = useState(false);
  return [
    hot,
    {
      onPointerEnter: () => setHot(true),
      onPointerLeave: () => setHot(false),
    },
  ] as const;
}

/**
 * Stop-motion "boil": four held frames, 0.15s each. The CSS steps the pose and
 * the filter steps the tear on the same period, so both jump together.
 */
const BOIL = {
  period: "0.6s",
  className: "motion-safe:animate-[crayon-boil_0.6s_steps(1,end)_infinite]",
};

/**
 * Pauses the seed animation under reduced motion. SMIL ignores the media
 * query, which only reaches the CSS half of the boil.
 */
function useBoilPause() {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () =>
      query.matches ? svg.pauseAnimations() : svg.unpauseAnimations();
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);
  return ref;
}

/**
 * Ragged edges. High-frequency noise pushes each edge pixel a few units
 * sideways, so a shape reads torn up close and smooth from afar. The wonky
 * outline itself comes from `lib/crayon.ts`.
 */
function TornEdge({
  id,
  scale = 7,
  boil = false,
}: {
  id: string;
  scale?: number;
  /** redraw the tear with a new seed on every beat of `BOIL` */
  boil?: boolean;
}) {
  return (
    <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence
        type="fractalNoise"
        baseFrequency="0.38"
        numOctaves="2"
        seed="4"
        result="noise"
      >
        {boil && (
          <animate
            attributeName="seed"
            values="4;11;19;27"
            dur={BOIL.period}
            calcMode="discrete"
            repeatCount="indefinite"
          />
        )}
      </feTurbulence>
      <feDisplacementMap
        in="SourceGraphic"
        in2="noise"
        scale={scale}
        xChannelSelector="R"
        yChannelSelector="G"
      />
    </filter>
  );
}

function Ticks({
  marks,
  width,
  className,
}: {
  marks: readonly Tick[];
  width: number;
  className: string;
}) {
  return (
    <g className={className} strokeWidth={width} strokeLinecap="round">
      {marks.map((t) => (
        <line key={`${t.x1}-${t.y1}`} {...t} />
      ))}
    </g>
  );
}

/* ── sun ─────────────────────────────────────────────── */

const sun = (() => {
  const rng = seeded(11);
  return {
    under: blob(rng, 94, 106, 82, 80, 0.06),
    body: blob(rng, 100, 100, 80, 78, 0.06),
    flame: ticks(rng, 100, 100, 70, 68, 16, Math.PI / 2, 26),
    red: ticks(rng, 100, 100, 70, 68, 8, Math.PI / 2, 22),
    cream: ticks(rng, 100, 100, 66, 64, 9, Math.PI / 2, 18),
    rays: Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2 + (rng() - 0.5) * 0.15;
      return petal(
        rng,
        100 + Math.cos(angle) * 70,
        100 + Math.sin(angle) * 70,
        angle,
        44 + rng() * 10,
        22,
      );
    }),
  };
})();

function Sun() {
  const edge = useId();
  const ref = useBoilPause();
  const [hot, hover] = useHot();
  return (
    <svg
      ref={ref}
      viewBox="0 0 200 200"
      className={cn("size-full overflow-visible", HIT, BOIL.className)}
      aria-hidden="true"
      {...hover}
    >
      <defs>
        <TornEdge id={edge} boil />
      </defs>
      {/* folded in behind the body at rest, fanned out on hover */}
      <motion.g
        filter={`url(#${edge})`}
        initial={false}
        animate={hot ? { scale: 1, rotate: 24 } : { scale: 0.62, rotate: 0 }}
        transition={HOT}
      >
        {sun.rays.map((ray, i) => (
          <path
            key={ray}
            d={ray}
            className={i % 2 ? "fill-crayon-flame" : "fill-crayon-red"}
          />
        ))}
      </motion.g>
      <motion.g
        filter={`url(#${edge})`}
        initial={false}
        animate={hot ? { scale: 1.08, rotate: -18 } : { scale: 1, rotate: 0 }}
        transition={HOT}
      >
        <path d={sun.under} className="fill-crayon-red" />
        <path d={sun.body} className="fill-crayon-sun" />
        <Ticks marks={sun.flame} width={6} className="stroke-crayon-flame" />
        <Ticks marks={sun.red} width={5} className="stroke-crayon-red" />
        <Ticks marks={sun.cream} width={5} className="stroke-crayon-cream" />
      </motion.g>
    </svg>
  );
}

/* ── sunflower ───────────────────────────────────────── */

const HEAD = { x: 150, y: 150 };

const flower = (() => {
  const rng = seeded(27);
  const count = 17;
  const petals = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.12;
    const length = 104 + rng() * 22;
    const width = 30 + rng() * 8;
    return {
      under: petal(rng, HEAD.x, HEAD.y, angle + 0.06, length + 8, width + 6),
      body: petal(rng, HEAD.x, HEAD.y, angle, length, width),
      vein: ticks(
        rng,
        HEAD.x + Math.cos(angle) * length * 0.62,
        HEAD.y + Math.sin(angle) * length * 0.62,
        length * 0.22,
        width * 0.18,
        2,
        angle,
        22,
      ),
    };
  });

  const spine = [
    [150, 180],
    [146, 300],
    [152, 420],
    [147, 540],
    [150, 660],
  ] as const;

  return {
    petals,
    stemUnder: band(
      rng,
      spine.map(([x, y]) => [x - 5, y] as const),
      20,
    ),
    stem: band(rng, spine, 20),
    stemTicks: ticks(rng, 149, 420, 4, 220, 9, Math.PI / 2, 26),
    leafRightUnder: petal(rng, 152, 430, -0.55, 150, 66),
    leafRight: petal(rng, 152, 424, -0.6, 140, 58),
    leafRightTicks: ticks(rng, 210, 386, 40, 10, 6, -0.6, 18),
    leafLeftUnder: petal(rng, 148, 530, Math.PI + 0.45, 140, 62),
    leafLeft: petal(rng, 148, 524, Math.PI + 0.5, 130, 54),
    leafLeftTicks: ticks(rng, 96, 496, 36, 10, 6, Math.PI + 0.5, 18),
    disc: blob(rng, HEAD.x, HEAD.y, 46, 45, 0.05),
    seeds: Array.from({ length: 22 }, (_, i) => {
      // a golden-angle spiral, the way a real head packs its seeds
      const r = 6 + Math.sqrt(i) * 7.4;
      const a = i * 2.39996;
      return {
        cx: Math.round((HEAD.x + Math.cos(a) * r) * 10) / 10,
        cy: Math.round((HEAD.y + Math.sin(a) * r) * 10) / 10,
        tone: i % 3 === 0 ? "fill-crayon-red" : "fill-crayon-sun",
      };
    }),
  };
})();

function Sunflower() {
  const edge = useId();
  const [hot, hover] = useHot();
  return (
    <>
      <motion.svg
        viewBox="0 0 300 660"
        className="size-full overflow-visible"
        aria-hidden="true"
        style={{ transformOrigin: "50% 100%" }}
        initial={false}
        animate={{ rotate: hot ? -1.5 : 0 }}
        transition={HOT}
      >
        <defs>
          <TornEdge id={edge} />
        </defs>
        <g filter={`url(#${edge})`}>
          <path d={flower.stemUnder} className="fill-crayon-teal" />
          <path d={flower.stem} className="fill-crayon-green" />
          <Ticks
            marks={flower.stemTicks}
            width={4}
            className="stroke-crayon-ink"
          />
          <path d={flower.leafRightUnder} className="fill-crayon-green" />
          <path d={flower.leafRight} className="fill-crayon-teal" />
          <Ticks
            marks={flower.leafRightTicks}
            width={5}
            className="stroke-crayon-green"
          />
          <path d={flower.leafLeftUnder} className="fill-crayon-teal" />
          <path d={flower.leafLeft} className="fill-crayon-green" />
          <Ticks
            marks={flower.leafLeftTicks}
            width={5}
            className="stroke-crayon-cream"
          />
          <motion.g
            initial={false}
            animate={
              hot ? { scale: 1.05, rotate: 10 } : { scale: 1, rotate: 0 }
            }
            transition={HOT}
          >
            {flower.petals.map((p) => (
              <path key={p.under} d={p.under} className="fill-crayon-red" />
            ))}
            {flower.petals.map((p) => (
              <g key={p.body}>
                <path d={p.body} className="fill-crayon-sun" />
                <Ticks
                  marks={p.vein}
                  width={4}
                  className="stroke-crayon-cream"
                />
              </g>
            ))}
          </motion.g>
          <motion.path
            d={flower.disc}
            className="fill-crayon-ink"
            initial={false}
            animate={{ scale: hot ? 1.03 : 1 }}
            transition={HOT}
          />
        </g>
        {/* clean on purpose, so the torn parts around them read rougher */}
        <motion.g
          initial={false}
          animate={hot ? { scale: 1.03, rotate: -15 } : { scale: 1, rotate: 0 }}
          transition={HOT}
        >
          {flower.seeds.map((s) => (
            <circle
              key={`${s.cx}-${s.cy}`}
              cx={s.cx}
              cy={s.cy}
              r={4.6}
              className={s.tone}
            />
          ))}
        </motion.g>
      </motion.svg>
      {/*
       * The hover target is a still copy of the outline. The drawing turns
       * and grows on hover, so hit-testing the drawing itself let a petal's
       * edge slide out from under the pointer, which ended the hover, which
       * slid it back, on repeat.
       */}
      <svg
        viewBox="0 0 300 660"
        className="absolute inset-0 size-full overflow-visible fill-transparent [&_path]:pointer-events-auto"
        aria-hidden="true"
        {...hover}
      >
        <path d={flower.stem} />
        <path d={flower.leafRightUnder} />
        <path d={flower.leafLeftUnder} />
        {flower.petals.map((p) => (
          <path key={p.under} d={p.under} />
        ))}
        <path d={flower.disc} />
      </svg>
    </>
  );
}

/* ── layout ──────────────────────────────────────────── */

/**
 * Two crayon cut-out pieces in the home page's side margins.
 *
 * Every position is anchored to the column's edge, `CONTENT_HALF_REM` out
 * from the centre, so nothing drawn ever touches the text. Below 1240px the
 * margins are too narrow to hold a piece clear of the column, so the garden
 * is not drawn at all.
 */
export function CrayonGarden({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed inset-0 hidden select-none overflow-hidden min-[1240px]:block",
        className,
      )}
    >
      <motion.div
        className="absolute top-[9vh] left-[calc(50%+16.8rem+9rem)] size-24"
        initial={{ y: "-400%", rotate: -24, opacity: 0 }}
        animate={{ y: 0, rotate: 0, opacity: 1 }}
        transition={{ ...DROP, delay: TIMING.sun, opacity: hold(TIMING.sun) }}
      >
        <Sun />
      </motion.div>

      <motion.div
        className="absolute -bottom-8 right-[calc(50%+16.8rem+7rem)] h-[min(46vh,23rem)] aspect-[300/660] origin-bottom"
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ duration: 1.4, ease: SETTLE, delay: TIMING.flower }}
      >
        <Sunflower />
      </motion.div>
    </div>
  );
}
