import type { Trigger } from "../types";
import { enter, leave } from "./boundary";
import { click, dblclick } from "./click";
import { down } from "./down";
import { drag } from "./drag";
import { hold } from "./hold";
import { move } from "./move";
import { rightclick } from "./rightclick";
import type { TriggerDef } from "./types";
import { up } from "./up";
import { wheel } from "./wheel";

export const TRIGGERS: Record<Trigger, TriggerDef> = {
  click,
  dblclick,
  rightclick,
  down,
  up,
  enter,
  leave,
  move,
  drag,
  hold,
  wheel,
};

export const GESTURE_TRIGGERS: ReadonlySet<Trigger> = new Set([
  "move",
  "drag",
  "hold",
  "wheel",
]);
