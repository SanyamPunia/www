import { listen } from "../listeners";
import type { PointTrigger } from "../types";
import { pressType, trackPointerType } from "./pointer-type";
import type { TriggerDef } from "./types";

function clickLike(
  type: "click" | "dblclick",
  trigger: PointTrigger,
): TriggerDef {
  return {
    kind: "point",
    setup({ target, accepts, emit }) {
      const untrack = trackPointerType();
      const unlisten = listen(target.node, type, (event) => {
        const e = event as MouseEvent;
        if (e.button !== 0) return;
        // For `click`, detail 0 is a keyboard or scripted click with no pointer
        // position, and detail above 1 is part of a double click.
        if (type === "click" && e.detail !== 1) return;
        const scope = target.scopeOf(e.target);
        const pointerType = pressType();
        if (!scope || !accepts(e, pointerType)) return;
        emit(
          { x: e.clientX, y: e.clientY, trigger, pointerType },
          scope,
          e.target,
        );
      });
      return () => {
        unlisten();
        untrack();
      };
    },
  };
}

export const click = clickLike("click", "click");
export const dblclick = clickLike("dblclick", "dblclick");
