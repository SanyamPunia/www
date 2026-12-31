import { listen } from "../listeners";
import type { PointerKind, TriggerPoint } from "../types";
import { onInterrupt } from "./gesture";
import { pointerTypeOf } from "./pointer-type";
import type { GestureHandle, TriggerDef } from "./types";

/** ms a press must last before the hold starts. */
export const HOLD_DELAY = 150;
/** ms from the start of the hold until progress reaches 1. */
export const HOLD_FULL = 1000;
/** A press that moves this far in CSS px is a drag, not a hold. */
export const HOLD_SLOP = 10;
/** ms between progress updates. */
const TICK = 16;

interface Press {
  point: TriggerPoint;
  handle: GestureHandle | null;
  started: number;
  timer: ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>;
  off: () => void;
}

/** A stream at the press point, with progress from 0 to 1, until release. */
export const hold: TriggerDef = {
  kind: "gesture",
  setup({ target, accepts, begin }) {
    const presses = new Map<number, Press>();

    const at = (p: Press): TriggerPoint => ({
      ...p.point,
      progress: p.handle
        ? Math.min((performance.now() - p.started) / HOLD_FULL, 1)
        : 0,
    });

    const finish = (id: number) => {
      const p = presses.get(id);
      if (!p) return;
      presses.delete(id);
      clearTimeout(p.timer);
      clearInterval(p.timer);
      p.off();
      p.handle?.end(at(p));
    };

    const offDown = listen(target.node, "pointerdown", (event) => {
      const e = event as PointerEvent;
      if (e.button !== 0) return;
      const scope = target.scopeOf(e.target);
      const pointerType: PointerKind = pointerTypeOf(e);
      if (!scope || !accepts(e, pointerType)) return;
      const origin = e.target;
      finish(e.pointerId);
      const id = e.pointerId;
      const press: Press = {
        point: {
          x: e.clientX,
          y: e.clientY,
          trigger: "hold",
          pointerType,
          progress: 0,
        },
        handle: null,
        started: 0,
        timer: setTimeout(() => {
          press.started = performance.now();
          press.handle = begin(at(press), scope, origin);
          press.timer = setInterval(
            () => press.handle?.update(at(press)),
            TICK,
          );
        }, HOLD_DELAY),
        off: () => {},
      };
      const offs = [
        listen(
          window,
          "pointermove",
          (ev) => {
            const m = ev as PointerEvent;
            if (m.pointerId !== id) return;
            if (
              Math.hypot(m.clientX - press.point.x, m.clientY - press.point.y) >
              HOLD_SLOP
            )
              finish(id);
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
