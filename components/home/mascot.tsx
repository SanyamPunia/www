"use client";

import { motion, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useSongPlaying } from "@/components/home/song-playing";

/*
 * The stick figure from the lab, small, living on the home page. It is the same
 * component as `components/labs/stick-figure/` in its `mascot` variant, loaded
 * on the client alone since it is a canvas and a frame loop, and it is
 * decoration: `aria-hidden` and out of the tab order, the call the portrait
 * makes.
 *
 * It arrives once the reader has settled: after `ARRIVE`, the rule slides down
 * to make room, and then the figure draws itself in standing on it. From there
 * the whole page is its world. The rule is a slab it can land on, and a throw
 * that misses the rule falls to the foot of the page.
 */

const Figure = dynamic(
  () => import("@/components/labs/stick-figure/figure").then((m) => m.Figure),
  { ssr: false },
);

/**
 * When the rule makes room, after the page has loaded (ms), and when the figure
 * starts to come up from behind it: while the rule is still settling, so the two
 * read as one move rather than two in a row.
 */
const ARRIVE = 10000;
const DRAW_AFTER = 300;
/** how far the rule comes down, about the figure's height less the gap already there */
const ROOM = "2.5rem";

export function MascotRule() {
  const rule = useRef<HTMLHRElement>(null);
  const reduced = useReducedMotion() ?? false;
  const [room, setRoom] = useState(false);
  const [show, setShow] = useState(false);
  const dance = useSongPlaying();

  useEffect(() => {
    const make = window.setTimeout(() => setRoom(true), ARRIVE);
    const draw = window.setTimeout(() => setShow(true), ARRIVE + DRAW_AFTER);
    return () => {
      window.clearTimeout(make);
      window.clearTimeout(draw);
    };
  }, []);

  return (
    <>
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{ height: room ? ROOM : 0 }}
        transition={
          reduced
            ? { duration: 0 }
            : { duration: 0.6, ease: [0.32, 0.72, 0, 1] }
        }
      />
      <hr ref={rule} className="border-stroke" />
      <Figure variant="mascot" slab={rule} show={show} dance={dance} />
    </>
  );
}
