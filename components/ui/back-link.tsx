"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { ArrowLeftIcon } from "@/components/icons";
import { LINE, Svg } from "@/components/icons/icon";
import { cn } from "@/lib/utils";

const MotionLink = motion.create(Link);

/*
 * The arrow and the house it folds into, on the icon set's 24 unit grid with
 * its line paint. Both are the same commands in the same order, a three-point
 * head then a four-point shaft, which is what lets Motion tween one string
 * into the other in every engine. CSS `d` would do it with no JS and does
 * nothing in Safari.
 *
 * The head turns into the roof and the shaft folds into the walls, each point
 * travelling to the corner nearest it, so no stroke crosses another on the
 * way. The house's ink box is centred on 12, 12 and inside the 2 to 22
 * keylines.
 */
const ARROW = {
  head: "M9.17 16.42L4.75 12L9.17 7.58",
  shaft: "M19.25 12L14.42 12L9.58 12L4.75 12",
};
const HOUSE = {
  head: "M4.25 11.25L12 4.75L19.75 11.25",
  shaft: "M17.75 10L17.75 19.25L6.25 19.25L6.25 10",
};

/*
 * The house's ink box, stroke included, on the same grid. Cropping the
 * viewBox to it, rather than drawing inside the 2 to 22 keylines, is what lets
 * the box itself be the alignment: the link aligns it on the text baseline, so
 * the walls stand on the baseline wherever the font, zoom or pixel density puts
 * it. Centring a padded 24 unit box in the line box sat it a pixel high on some
 * screens.
 *
 * 0.76em is the house's height. The ascender of the h in "home" is 0.735em,
 * and a pointed roof reads lower than a flat top, so the apex overshoots it by
 * 0.025em the way a type designer overshoots the apex of an A. The width
 * follows the crop's 17.75 by 16.75. The resting arrow is centred in the same
 * box, 0.38em above the baseline, which is where it sat before.
 */
const HOUSE_INK = "3.125 3.625 17.75 16.75";

const LINK =
  "group inline-flex w-fit gap-1.5 text-meta text-text-muted transition-colors duration-200 hover:text-text-primary focus-visible:rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/15";

/*
 * The glyph is inset inside its own viewBox, so the icon's box lines up with
 * the column while the visible stroke sits a couple of pixels right of the
 * text below it. The negative margin pulls the optical edge flush, not the
 * box.
 */
const ICON = "-ml-0.5 size-3.75 shrink-0";

/**
 * The one back affordance. Chrome, so it sits at `text-meta` and muted.
 *
 * A link home turns its arrow into a house on hover and on focus, since that
 * says where it goes. A link back to an index keeps the arrow and nudges it,
 * since there is no glyph for "the list you came from".
 *
 * The rounded-cap rule goes on a span rather than the anchor, or it would run
 * under the arrow as well as the word.
 */
export function BackLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const label = (
    <span className="relative after:absolute after:inset-x-0 after:bottom-[-0.1em] after:h-[0.14em] after:rounded-full after:bg-stroke-strong after:transition-colors after:duration-200 group-hover:after:bg-text-primary">
      {children}
    </span>
  );

  if (href !== "/") {
    return (
      <Link href={href} className={cn(LINK, "items-center")}>
        <ArrowLeftIcon
          aria-hidden="true"
          className={cn(
            ICON,
            "transition-transform duration-200 group-hover:-translate-x-0.5",
          )}
        />
        {label}
      </Link>
    );
  }

  // A short spring with no bounce: a bounce overshoots the corners and the
  // roof briefly pokes past its own walls. Reduced motion swaps the shape in
  // one frame, since the change of glyph is the information and the travel is
  // not.
  const transition = reduce
    ? { duration: 0 }
    : { type: "spring" as const, duration: 0.32, bounce: 0 };
  const doorIn = reduce
    ? { duration: 0 }
    : { duration: 0.16, delay: 0.14, ease: [0.23, 1, 0.32, 1] as const };
  const doorOut = reduce ? { duration: 0 } : { duration: 0.08 };

  return (
    <MotionLink
      href={href}
      className={cn(LINK, "items-baseline")}
      initial="rest"
      animate="rest"
      whileHover="home"
      whileFocus="home"
    >
      <Svg viewBox={HOUSE_INK} className="h-[0.76em] w-[0.805em] shrink-0">
        <motion.path
          {...LINE}
          variants={{ rest: { d: ARROW.head }, home: { d: HOUSE.head } }}
          transition={transition}
        />
        <motion.path
          {...LINE}
          variants={{ rest: { d: ARROW.shaft }, home: { d: HOUSE.shaft } }}
          transition={transition}
        />
        {/* The door. Solid rather than drawn in line: at 9px an outlined door
            leaves a gap under a pixel between its jambs and closes into a
            smudge, where a filled one still reads as a door at 1x. It has no
            counterpart in the arrow, so it grows up from the floor once the
            walls have nearly landed, and leaves first on the way back. */}
        <motion.rect
          x={10.25}
          y={14.25}
          width={3.5}
          height={5}
          rx={0.6}
          fill="currentColor"
          stroke="none"
          style={{ originX: 0.5, originY: 1 }}
          variants={{
            rest: { opacity: 0, scaleY: 0, transition: doorOut },
            home: { opacity: 1, scaleY: 1, transition: doorIn },
          }}
        />
      </Svg>
      {label}
    </MotionLink>
  );
}
