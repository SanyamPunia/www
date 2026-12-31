import { listen } from "../listeners";
import { createPath, onInterrupt } from "./gesture";
import { pointerTypeOf } from "./pointer-type";
import type { GestureHandle, TriggerDef } from "./types";

/** CSS px a press must travel before it counts as a drag. */
export const DRAG_THRESHOLD = 4;

interface Press {
  x: number;
  y: number;
  scope: Element;
  handle: GestureHandle | null;
  path: ReturnType<typeof createPath>;
  off: () => void;
}

/** A stream from a press that moves past the threshold, until release. */
export const drag: TriggerDef = {
  kind: "gesture",
  setup({ target, accepts, begin }) {
    const presses = new Map<number, Press>();

    const finish = (id: number) => {
      const p = presses.get(id);
      if (!p) return;
      presses.delete(id);
      p.off();
      p.handle?.end(p.path.last());
    };

    const offDown = listen(target.node, "pointerdown", (event) => {
      const e = event as PointerEvent;
      if (e.button !== 0) return;
      const scope = target.scopeOf(e.target);
      const pointerType = pointerTypeOf(e);
      // Checked on the press, before the drag itself selects any text.
      if (!scope || !accepts(e, pointerType)) return;
      const origin = e.target;
      finish(e.pointerId);
      const id = e.pointerId;
      const press: Press = {
        x: e.clientX,
        y: e.clientY,
        scope,
        handle: null,
        path: createPath({ trigger: "drag", pointerType }, (point) => {
          if (press.handle) press.handle.update(point);
          else press.handle = begin(point, scope, origin);
        }),
        off: () => {},
      };
      // The move and release listeners live on window only while a press is down.
      const offs = [
        listen(
          window,
          "pointermove",
          (ev) => {
            const m = ev as PointerEvent;
            if (m.pointerId !== id) return;
            if (!press.handle) {
              if (
                Math.hypot(m.clientX - press.x, m.clientY - press.y) <
                DRAG_THRESHOLD
              )
                return;
              // The drag starts where the press was, so the path has no gap at its start.
              press.path.push(e);
            }
            press.path.push(m);
          },
          true,
        ),
        listen(
          window,
          "pointerup",
          (ev) => (ev as PointerEvent).pointerId === id && finish(id),
          true,
        ),
        onInterrupt(id, () => finish(id)),
      ];
      press.off = () => {
        for (const off of offs) off();
      };
      presses.set(id, press);
    });

    return () => {
      offDown();
      for (const id of [...presses.keys()]) finish(id);
    };
  },
};
