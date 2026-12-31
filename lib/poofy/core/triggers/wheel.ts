import { listen } from "../listeners";
import type { TriggerPoint } from "../types";
import { IDLE, onInterrupt } from "./gesture";
import type { GestureHandle, TriggerDef } from "./types";

const LINE = 16;

/** `deltaY` in CSS px, whatever unit the device reports in. */
function pixels(e: WheelEvent): { x: number; y: number } {
  const k =
    e.deltaMode === 1 ? LINE : e.deltaMode === 2 ? window.innerHeight : 1;
  return { x: e.deltaX * k, y: e.deltaY * k };
}

/** A stream while the wheel turns over the target. Ends after a short pause. */
export const wheel: TriggerDef = {
  kind: "gesture",
  setup({ target, accepts, begin }) {
    let live: {
      handle: GestureHandle;
      last: TriggerPoint;
      timer: ReturnType<typeof setTimeout>;
      off: () => void;
    } | null = null;

    const finish = () => {
      if (!live) return;
      const g = live;
      live = null;
      clearTimeout(g.timer);
      g.off();
      g.handle.end(g.last);
    };

    const off = listen(target.node, "wheel", (event) => {
      const e = event as WheelEvent;
      const scope = target.scopeOf(e.target);
      if (!scope) return;
      const d = pixels(e);
      const size = Math.hypot(d.x, d.y) || 1;
      const point: TriggerPoint = {
        x: e.clientX,
        y: e.clientY,
        trigger: "wheel",
        pointerType: "mouse",
        direction: { x: d.x / size, y: d.y / size },
        delta: d.y,
      };
      if (live) {
        live.last = point;
        live.handle.update(point);
        clearTimeout(live.timer);
        live.timer = setTimeout(finish, IDLE);
        return;
      }
      // Ctrl+wheel is a pinch zoom on a trackpad, which the modifier skip covers.
      if (!accepts(e, "mouse")) return;
      live = {
        handle: begin(point, scope, e.target),
        last: point,
        timer: setTimeout(finish, IDLE),
        off: onInterrupt(null, finish),
      };
    });

    return () => {
      off();
      finish();
    };
  },
};
