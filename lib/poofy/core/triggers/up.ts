import { listen } from "../listeners";
import { pointerTypeOf } from "./pointer-type";
import type { TriggerDef } from "./types";

export const up: TriggerDef = {
  kind: "point",
  setup({ target, accepts, emit }) {
    return listen(target.node, "pointerup", (event) => {
      const e = event as PointerEvent;
      if (e.button !== 0) return;
      const scope = target.scopeOf(e.target);
      const pointerType = pointerTypeOf(e);
      if (!scope || !accepts(e, pointerType)) return;
      emit(
        { x: e.clientX, y: e.clientY, trigger: "up", pointerType },
        scope,
        e.target,
      );
    });
  },
};
