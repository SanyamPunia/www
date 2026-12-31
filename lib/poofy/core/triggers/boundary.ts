import { pointerTypeOf } from "./pointer-type";
import type { TriggerDef } from "./types";

function boundaryTrigger(kind: "enter" | "leave"): TriggerDef {
  return {
    kind: "point",
    setup({ target, accepts, emit }) {
      return target.boundary(kind, (e, scope) => {
        const pointerType = pointerTypeOf(e);
        if (!accepts(e, pointerType)) return;
        emit(
          { x: e.clientX, y: e.clientY, trigger: kind, pointerType },
          scope,
          e.target,
        );
      });
    },
  };
}

export const enter = boundaryTrigger("enter");
export const leave = boundaryTrigger("leave");
