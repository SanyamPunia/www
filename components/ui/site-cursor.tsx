"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { CONTROLS, poofy } from "@/lib/poofy";
import { confetti } from "@/lib/poofy/effects/confetti";

/**
 * Routes that keep the native cursor everywhere. The demos in this post read
 * `getComputedStyle(el).cursor` and print it, and the site cursor turns most of
 * those readouts into `none`.
 */
const OFF_ROUTES = new Set(["/blog/the-cursor-forgets-you-are-dragging"]);

const PIXEL_COLORS = [
  "var(--color-confetti-rose)",
  "var(--color-confetti-amber)",
  "var(--color-confetti-mint)",
  "var(--color-confetti-lilac)",
  "var(--color-confetti-sky)",
];
/** Live pixels this binding may hold. Its oldest go first, so fast clicking cannot pile up. */
const MAX_PIXELS = 48;

/**
 * A drawn arrow in place of the system cursor, plus a pop of confetti pixels
 * on click.
 *
 * It only replaces the cursor where the page left the choice to it. The
 * stylesheet hides the native cursor through a zero-specificity rule, so any
 * element that declares its own (text fields, grab handles, a resize scrub, a
 * lab that draws its own pointer) computes something other than `none`. There
 * the arrow hides and the native cursor shows. See CLAUDE.md.
 */
export function SiteCursor() {
  const pathname = usePathname();
  const off = OFF_ROUTES.has(pathname);
  const cursorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cursor = cursorRef.current;
    // `navigator.webdriver` is the preview recorder and the OG renderer. Their
    // Playwright mouse is a real mouse, and the clips are meant to show none.
    if (off || !cursor || navigator.webdriver) return;

    const root = document.documentElement;
    const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
    const forcedColors = matchMedia("(forced-colors: active)");
    let frame = 0;
    let x = 0;
    let y = 0;
    let target: Element | null = null;
    let shown = false;

    const show = (next: boolean) => {
      if (next === shown) return;
      shown = next;
      cursor.style.opacity = next ? "1" : "0";
    };

    const ours = (el: Element | null) =>
      el !== null &&
      el.localName !== "iframe" &&
      document.pointerLockElement === null &&
      getComputedStyle(el).cursor === "none" &&
      el.closest(".cursor-none") === null;

    const paint = () => {
      frame = 0;
      cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      show(ours(target));
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(paint);
    };

    const hide = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      show(false);
      delete root.dataset.siteCursor;
    };

    const onMove = (event: PointerEvent) => {
      if (
        event.pointerType !== "mouse" ||
        !finePointer.matches ||
        forcedColors.matches
      ) {
        hide();
        return;
      }
      root.dataset.siteCursor = "on";
      x = event.clientX;
      y = event.clientY;
      target = event.target instanceof Element ? event.target : null;
      schedule();
    };

    // poofy draws the burst on its own canvas. `down`, not `click`: its click
    // trigger plays only the first click of a quick run. Controls keep their
    // own press feedback, so a press on one emits nothing.
    const stopBurst = poofy(confetti, {
      on: "down",
      pointerTypes: ["mouse"],
      // A double or triple click selects text, and this skip then swallowed
      // every burst after it.
      skip: { selection: false },
      filter: (event) => {
        const el = event.target instanceof Element ? event.target : null;
        return ours(el) && el?.closest(CONTROLS) === null;
      },
      limit: MAX_PIXELS,
      options: { colors: PIXEL_COLORS },
    });

    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      // A press can change the cursor without a move, a drag taking `grabbing`.
      schedule();
    };
    const onUp = () => schedule();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Tab" || event.key === "Escape") hide();
    };
    const onVisibility = () => {
      if (document.hidden) hide();
    };

    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointerup", onUp, { passive: true });
    document.addEventListener("pointercancel", hide, { passive: true });
    document.addEventListener("pointerlockchange", schedule);
    document.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVisibility);
    root.addEventListener("pointerleave", hide, { passive: true });
    window.addEventListener("blur", hide);
    finePointer.addEventListener("change", hide);
    forcedColors.addEventListener("change", hide);

    return () => {
      hide();
      stopBurst({ immediate: true });
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", hide);
      document.removeEventListener("pointerlockchange", schedule);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVisibility);
      root.removeEventListener("pointerleave", hide);
      window.removeEventListener("blur", hide);
      finePointer.removeEventListener("change", hide);
      forcedColors.removeEventListener("change", hide);
    };
  }, [off]);

  if (off) return null;

  // At the top of the z-index range, above the toaster and the Radix portals,
  // since a cursor drawn under a menu is a cursor that vanishes.
  return (
    <div
      ref={cursorRef}
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-2147483647 -mt-[2px] -ml-[3px] h-[22px] w-[20px] opacity-0 [view-transition-name:site-cursor]"
    >
      {/* px rather than the spacing scale, like a hairline: a cursor stays
            the size the system draws one. The wrapper is the arrow's own box,
            since a page transition captures an element by its box and a 0px
            one came out empty. Its negative margin puts the tip on the
            pointer's hotspot, and the tilt turns about that same tip so the
            hotspot never moves. */}
      <svg
        viewBox="0 0 20 22"
        className="block size-full origin-[3px_2px] -rotate-14 overflow-visible fill-text-primary stroke-bg"
        strokeWidth={3}
        strokeLinejoin="round"
        paintOrder="stroke fill"
        aria-hidden="true"
      >
        <path d="M4.1 2.7Q3 2 3 3.3V16.4Q3 18 4.2 16.9L7.1 14.2Q7.6 13.8 8.2 13.8L12.6 13.6Q14.2 13.5 13.1 12.4Z" />
      </svg>
    </div>
  );
}
