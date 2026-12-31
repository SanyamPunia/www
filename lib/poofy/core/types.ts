export type PointerKind = "mouse" | "pen" | "touch";

export type PointTrigger =
  | "click"
  | "dblclick"
  | "rightclick"
  | "down"
  | "up"
  | "enter"
  | "leave";
export type GestureTrigger = "move" | "drag" | "hold" | "wheel";
export type Trigger = PointTrigger | GestureTrigger;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A position in viewport CSS pixels, plus what the trigger knows about it. */
export interface TriggerPoint {
  x: number;
  y: number;
  trigger: Trigger;
  pointerType: PointerKind;
  velocity?: { x: number; y: number };
  progress?: number;
  direction?: { x: number; y: number };
  delta?: number;
}

export interface Env {
  /** Seeded in tests. Use it in place of `Math.random`. */
  random(): number;
  /** Resolves a CSS color, including `var(--x)` and `currentColor`, to a canvas color. */
  color(token: string): string;
  dpr: number;
}

export interface Instance {
  /** Streams only: a new point or new progress for the live gesture. */
  update?(point: TriggerPoint): void;
  /** Streams only: the gesture ended. */
  end?(point: TriggerPoint): void;
  /** Advances by `dt` milliseconds. Returns false when the instance is finished. */
  step(dt: number): boolean;
  /** Draws in CSS pixels. The stage sets the DPR transform. */
  draw(g: CanvasRenderingContext2D): void;
  /** The area this instance painted, in CSS pixels. The stage clears it next frame. */
  bounds(): Rect;
}

export interface Effect<O> {
  name: string;
  kind: "burst" | "stream";
  defaults: O;
  /** Rough draw cost, for example a particle count. Counts against the global budget. */
  cost: number | ((options: O) => number);
  create(point: TriggerPoint, options: O, env: Env): Instance;
}

export interface SkipRules {
  /** Ctrl, meta or alt is down. */
  modifiers: boolean;
  /** An earlier handler called `preventDefault`. */
  defaultPrevented: boolean;
  /** The page has a non-empty text selection. */
  selection: boolean;
  reducedMotion: boolean;
  forcedColors: boolean;
}

export interface BaseConfig {
  on: Trigger | readonly Trigger[];
  /** An element, a selector for event delegation, or `window`. Default `window`. */
  target?: Element | string | Window;
  /** Default: all pointer types. */
  pointerTypes?: readonly PointerKind[];
  /** Return false to skip this event. */
  filter?: (event: Event) => boolean;
  /** Turns default skips on or off. All are on by default. */
  skip?: Partial<SkipRules>;
  /** Most live cost this binding may hold. Its oldest effects go first. Default: no limit. */
  limit?: number;
}

export type Config<O> = BaseConfig & { options?: Partial<O> };

export interface StopOptions {
  /** Also removes this binding's live effects. Default: live bursts finish. */
  immediate?: boolean;
}

export type Stop = (options?: StopOptions) => void;
