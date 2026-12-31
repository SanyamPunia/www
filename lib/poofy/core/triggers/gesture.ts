import { listen } from "../listeners";
import type { TriggerPoint } from "../types";

/** CSS px between the points a moving gesture sends. */
export const SPACING = 6;
/** A `move` or `wheel` gesture ends after this many ms with no event. */
export const IDLE = 150;

/**
 * Turns raw positions into points at a fixed spacing along the path, so a
 * fast pointer that jumps 100px between events still leaves no gaps.
 */
export function createSpacer(spacing = SPACING) {
  let last: { x: number; y: number } | null = null;
  let carry = 0;
  return (x: number, y: number, out: (x: number, y: number) => void): void => {
    if (!last) {
      last = { x, y };
      out(x, y);
      return;
    }
    const dx = x - last.x;
    const dy = y - last.y;
    const dist = Math.hypot(dx, dy);
    if (dist === 0) return;
    let next = spacing - carry;
    let emittedAt = -carry;
    while (next <= dist) {
      out(last.x + (dx * next) / dist, last.y + (dy * next) / dist);
      emittedAt = next;
      next += spacing;
    }
    carry = dist - emittedAt;
    last = { x, y };
  };
}

/** Smoothed pointer velocity in CSS px per ms. */
export function createVelocity() {
  let prev: { x: number; y: number; t: number } | null = null;
  const v = { x: 0, y: 0 };
  return (x: number, y: number, t: number): { x: number; y: number } => {
    if (prev && t > prev.t) {
      const k = 0.3;
      v.x = v.x * (1 - k) + ((x - prev.x) / (t - prev.t)) * k;
      v.y = v.y * (1 - k) + ((y - prev.y) / (t - prev.t)) * k;
    }
    prev = { x, y, t };
    return { x: v.x, y: v.y };
  };
}

/** The real samples behind a `pointermove`, where the engine gives them. */
export function samples(event: PointerEvent): PointerEvent[] {
  const list = event.getCoalescedEvents?.() ?? [];
  return list.length > 0 ? list : [event];
}

/**
 * Feeds a moving gesture: each sample goes through the spacer, and each
 * spaced point goes to `send` with the current velocity.
 */
export function createPath(
  base: Omit<TriggerPoint, "x" | "y">,
  send: (point: TriggerPoint) => void,
) {
  const spacer = createSpacer();
  const velocity = createVelocity();
  let last: TriggerPoint = { ...base, x: 0, y: 0 };
  return {
    push(event: PointerEvent): void {
      for (const s of samples(event)) {
        const v = velocity(s.clientX, s.clientY, s.timeStamp);
        spacer(s.clientX, s.clientY, (x, y) => {
          last = { ...base, x, y, velocity: v };
          send(last);
        });
        last = { ...base, x: s.clientX, y: s.clientY, velocity: v };
      }
    },
    last: () => last,
  };
}

/**
 * Ends a gesture on the events that cut it short: the browser taking over a
 * touch, capture moving away, the window losing focus, the tab hiding.
 */
export function onInterrupt(
  pointerId: number | null,
  end: () => void,
): () => void {
  const mine = (event: Event) =>
    pointerId === null || (event as PointerEvent).pointerId === pointerId;
  const offs = [
    listen(window, "pointercancel", (e) => mine(e) && end(), true),
    listen(window, "lostpointercapture", (e) => mine(e) && end(), true),
    listen(window, "blur", end),
    listen(document, "visibilitychange", () => document.hidden && end()),
  ];
  return () => {
    for (const off of offs) off();
  };
}
