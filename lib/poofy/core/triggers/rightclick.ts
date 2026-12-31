import { listen } from "../listeners";
import { toPointerKind } from "./pointer-type";
import type { TriggerDef } from "./types";

/** A context menu this long after a mouse press belongs to that press. */
const MOUSE_WINDOW = 600;
/** A touch long-press opens the menu after about 500 to 800 ms. */
const TOUCH_WINDOW = 1500;

interface Press {
  event: PointerEvent;
  time: number;
  ctrl: boolean;
}

/**
 * `contextmenu` also fires for the menu key and Shift+F10, with no pointer
 * position. So this trigger fires only when a press that opens the menu came
 * first, and it plays at that press.
 */
export const rightclick: TriggerDef = {
  kind: "point",
  setup({ target, accepts, emit }) {
    let press: Press | null = null;
    const offDown = listen(
      window,
      "pointerdown",
      (event) => {
        const e = event as PointerEvent;
        const opens =
          e.button === 2 ||
          (e.button === 0 && e.ctrlKey) ||
          (e.button === 0 && e.pointerType === "touch");
        press = opens
          ? { event: e, time: e.timeStamp, ctrl: e.button === 0 && e.ctrlKey }
          : null;
      },
      true,
    );
    const offMenu = listen(target.node, "contextmenu", (event) => {
      const e = event as MouseEvent;
      const p = press;
      press = null;
      if (!p) return;
      const pointerType = toPointerKind(p.event.pointerType) ?? "mouse";
      const within = pointerType === "touch" ? TOUCH_WINDOW : MOUSE_WINDOW;
      if (e.timeStamp - p.time > within) return;
      const scope = target.scopeOf(e.target);
      if (!scope || !accepts(e, pointerType, { allowCtrl: p.ctrl })) return;
      emit(
        {
          x: p.event.clientX,
          y: p.event.clientY,
          trigger: "rightclick",
          pointerType,
        },
        scope,
        e.target,
      );
    });
    return () => {
      press = null;
      offDown();
      offMenu();
    };
  },
};
