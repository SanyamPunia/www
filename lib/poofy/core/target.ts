import { listen } from "./listeners";
import type { ResolvedTarget } from "./triggers/types";

type BoundaryHandler = (event: PointerEvent, scope: Element) => void;

/** `pointerenter` and `pointerleave` do not bubble, so they go on the element itself. */
function direct(element: Element): ResolvedTarget["boundary"] {
  return (kind, handler) =>
    listen(
      element,
      kind === "enter" ? "pointerenter" : "pointerleave",
      (event) => handler(event as PointerEvent, element),
    );
}

export function resolveTarget(
  target: Element | string | Window | undefined,
): ResolvedTarget {
  if (target === undefined || target === window) {
    const root = document.documentElement;
    // `pointerenter` and `pointerleave` do not fire on `window`.
    return { node: window, scopeOf: () => root, boundary: direct(root) };
  }
  if (typeof target === "string") {
    const scopeOf = (t: EventTarget | null) =>
      t instanceof Element ? t.closest(target) : null;
    // Event delegation: `pointerover` and `pointerout` bubble, and the related
    // target says whether the pointer crossed the matched element's edge.
    return {
      node: document,
      scopeOf,
      boundary: (kind, handler: BoundaryHandler) =>
        listen(
          document,
          kind === "enter" ? "pointerover" : "pointerout",
          (event) => {
            const e = event as PointerEvent;
            const scope = scopeOf(e.target);
            if (!scope) return;
            const other = e.relatedTarget;
            if (other instanceof Node && scope.contains(other)) return;
            handler(e, scope);
          },
        ),
    };
  }
  const element = target as Element;
  return { node: element, scopeOf: () => element, boundary: direct(element) };
}
