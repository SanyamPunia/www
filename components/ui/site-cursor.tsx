"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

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
const PIXELS_PER_BURST = 8;
/** Oldest pixels are dropped past this, so fast clicking cannot pile up nodes. */
const MAX_PIXELS = 48;

/** Controls keep their own press feedback, so a click on one emits nothing. */
const NO_BURST =
  'a, button, input, label, select, summary, textarea, [role="button"], [role="menuitem"], [contenteditable="true"]';

interface Pixel {
  element: HTMLSpanElement;
  animation: Animation;
}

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
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cursor = cursorRef.current;
    const layer = layerRef.current;
    // `navigator.webdriver` is the preview recorder and the OG renderer. Their
    // Playwright mouse is a real mouse, and the clips are meant to show none.
    if (off || !cursor || !layer || navigator.webdriver) return;

    const root = document.documentElement;
    const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
    const forcedColors = matchMedia("(forced-colors: active)");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const pixels = new Set<Pixel>();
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

    const drop = (pixel: Pixel) => {
      pixels.delete(pixel);
      pixel.animation.cancel();
      pixel.element.remove();
    };

    const burst = (event: PointerEvent) => {
      const el = event.target instanceof Element ? event.target : null;
      if (
        reducedMotion.matches ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.defaultPrevented ||
        !ours(el) ||
        // No selection check: a double or triple click selects text, and the
        // guard then swallowed every burst after it.
        el?.closest(NO_BURST)
      ) {
        return;
      }

      while (pixels.size > MAX_PIXELS) {
        const oldest = pixels.values().next().value;
        if (oldest) drop(oldest);
      }

      for (let i = 0; i < PIXELS_PER_BURST; i++) {
        const element = document.createElement("span");
        const size = i % 3 === 0 ? 2 : 3;
        Object.assign(element.style, {
          position: "absolute",
          left: `${event.clientX}px`,
          top: `${event.clientY}px`,
          width: `${size}px`,
          height: `${size}px`,
          backgroundColor: PIXEL_COLORS[i % PIXEL_COLORS.length],
        });
        layer.append(element);

        const angle =
          (i / PIXELS_PER_BURST) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
        const distance = 18 + Math.random() * 18;
        const dx = Math.cos(angle) * distance;
        const dy = Math.sin(angle) * distance;
        // Out fast, then a short fall as it fades, so the pixels read as
        // thrown rather than expanding on a ring.
        const animation = element.animate(
          [
            { transform: "translate(-1px, -1px)", opacity: 0.95 },
            {
              transform: `translate(${dx * 0.75}px, ${dy * 0.65}px)`,
              opacity: 0.85,
              offset: 0.55,
            },
            {
              transform: `translate(${dx}px, ${dy + 8}px) scale(0.3)`,
              opacity: 0,
            },
          ],
          {
            duration: 420 + i * 12,
            easing: "cubic-bezier(0.2, 0.7, 0.4, 1)",
            fill: "forwards",
          },
        );
        const pixel = { element, animation };
        pixels.add(pixel);
        animation.finished.then(
          () => drop(pixel),
          () => {},
        );
      }
    };

    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      burst(event);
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
      for (const pixel of pixels) drop(pixel);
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

  // Both layers sit at the top of the z-index range, above the toaster and the
  // Radix portals, since a cursor drawn under a menu is a cursor that vanishes.
  return (
    <>
      <div
        ref={layerRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-2147483646 overflow-hidden"
      />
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
    </>
  );
}
