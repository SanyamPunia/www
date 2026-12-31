import { listen } from "../listeners";
import type { PointerKind } from "../types";

let last: PointerKind = "mouse";

export function toPointerKind(value: string | undefined): PointerKind | null {
  return value === "mouse" || value === "pen" || value === "touch"
    ? value
    : null;
}

/**
 * Records the type of each `pointerdown`. `click`, `dblclick` and
 * `contextmenu` cannot be trusted for it: older Safari sends them as a
 * `MouseEvent` with no `pointerType`, and WebKit reports "mouse" for a click
 * that came from a tap.
 */
export function trackPointerType(): () => void {
  return listen(
    window,
    "pointerdown",
    (event) => {
      last = toPointerKind((event as PointerEvent).pointerType) ?? last;
    },
    true,
  );
}

/** The type of a pointer event, from the event itself. */
export function pointerTypeOf(event: Event): PointerKind {
  return toPointerKind((event as Partial<PointerEvent>).pointerType) ?? last;
}

/** The type of the press that led to a click-like event. */
export function pressType(): PointerKind {
  return last;
}
