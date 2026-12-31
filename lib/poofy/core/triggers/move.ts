import { listen } from "../listeners";
import { createPath, IDLE, onInterrupt } from "./gesture";
import { pointerTypeOf } from "./pointer-type";
import type { GestureHandle, TriggerDef } from "./types";

interface Live {
  handle: GestureHandle;
  path: ReturnType<typeof createPath>;
  scope: Element;
  timer: ReturnType<typeof setTimeout>;
  offInterrupt: () => void;
}

/** A stream while the pointer moves over the target. One gesture per pointer. */
export const move: TriggerDef = {
  kind: "gesture",
  setup({ target, accepts, begin }) {
    const live = new Map<number, Live>();

    const finish = (id: number) => {
      const g = live.get(id);
      if (!g) return;
      live.delete(id);
      clearTimeout(g.timer);
      g.offInterrupt();
      g.handle.end(g.path.last());
    };

    const offMove = listen(target.node, "pointermove", (event) => {
      const e = event as PointerEvent;
      const scope = target.scopeOf(e.target);
      const current = live.get(e.pointerId);
      if (current && current.scope !== scope) finish(e.pointerId);
      if (!scope) return;

      let g = live.get(e.pointerId);
      if (!g) {
        const pointerType = pointerTypeOf(e);
        if (!accepts(e, pointerType)) return;
        const origin = e.target;
        let handle: GestureHandle | null = null;
        const path = createPath({ trigger: "move", pointerType }, (point) => {
          if (handle) handle.update(point);
          else handle = begin(point, scope, origin);
        });
        path.push(e);
        if (!handle) return;
        const id = e.pointerId;
        g = {
          handle,
          path,
          scope,
          timer: setTimeout(() => finish(id), IDLE),
          offInterrupt: onInterrupt(id, () => finish(id)),
        };
        live.set(id, g);
        return;
      }
      g.path.push(e);
      clearTimeout(g.timer);
      const id = e.pointerId;
      g.timer = setTimeout(() => finish(id), IDLE);
    });

    const offLeave = target.boundary("leave", (e) => finish(e.pointerId));

    return () => {
      offMove();
      offLeave();
      for (const id of [...live.keys()]) finish(id);
    };
  },
};
