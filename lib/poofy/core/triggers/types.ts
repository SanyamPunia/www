import type { PointerKind, TriggerPoint } from "../types";

export interface ResolvedTarget {
  /** Where the native listener goes. */
  node: EventTarget;
  /** The bound element an event belongs to, or null when it is outside the target. */
  scopeOf(target: EventTarget | null): Element | null;
  /** Calls `handler` when the pointer enters or leaves the target. */
  boundary(
    kind: "enter" | "leave",
    handler: (event: PointerEvent, scope: Element) => void,
  ): () => void;
}

export interface AcceptOptions {
  /** macOS opens the context menu on ctrl+click, so `rightclick` allows ctrl. */
  allowCtrl?: boolean;
}

export interface GestureHandle {
  update(point: TriggerPoint): void;
  end(point: TriggerPoint): void;
}

export interface TriggerContext {
  target: ResolvedTarget;
  /**
   * Runs `pointerTypes`, the default skips and `filter` on the event that
   * starts an interaction. A gesture calls it on its first event, not when it
   * begins, so a text selection made by the drag itself does not cancel it.
   */
  accepts(
    event: Event,
    pointerType: PointerKind,
    options?: AcceptOptions,
  ): boolean;
  /** Plays once, resolving colors at this event's origin without saving it. */
  emit(point: TriggerPoint, scope: Element, origin: EventTarget | null): void;
  /** Starts a gesture with its own accepted origin, retained only while active. */
  begin(
    point: TriggerPoint,
    scope: Element,
    origin: EventTarget | null,
  ): GestureHandle;
}

export interface TriggerDef {
  kind: "point" | "gesture";
  setup(context: TriggerContext): () => void;
}
