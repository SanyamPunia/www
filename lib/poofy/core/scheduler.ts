import { getClock } from "./clock";
import { warn } from "./dev";
import {
  allocate,
  createStageState,
  destroy,
  ensureCanvas,
  raise,
  release,
  type StageState,
} from "./stage";
import type { Instance } from "./types";

const FAR = Number.POSITIVE_INFINITY;

export const DEFAULT_BUDGET = 2000;
/** A background tab can return after seconds. Longer steps make effects jump. */
export const MAX_DT = 50;

export interface Entry {
  instance: Instance;
  owner: number;
  cost: number;
  /** Bursts move with the document. Streams follow the pointer in the viewport. */
  scrolls: boolean;
  scrollX: number;
  scrollY: number;
}

export interface Runtime {
  stage: StageState;
  entries: Entry[];
  total: number;
  budget: number;
  bindings: number;
  nextId: number;
  frame: number | null;
  last: number;
}

const KEY = Symbol.for("poofy.runtime");

/** Shared on a global key, so two copies of the library draw on one canvas with one loop. */
export function getRuntime(): Runtime {
  const store = globalThis as { [KEY]?: Runtime };
  store[KEY] ??= {
    stage: createStageState(),
    entries: [],
    total: 0,
    budget: DEFAULT_BUDGET,
    bindings: 0,
    nextId: 1,
    frame: null,
    last: 0,
  };
  return store[KEY];
}

/**
 * Makes the canvas ready, so an effect's `create` sees the right DPR. The
 * top-layer check queries the whole document and a gesture can play many
 * times per event, so it runs once per frame id. Every copy of the library
 * requests a new id each frame, so this holds whichever copy runs the loop.
 */
export function prepare(rt: Runtime): void {
  ensureCanvas(rt.stage);
  allocate(rt.stage);
  const s = rt.stage;
  if (s.checked !== rt.frame) {
    s.checked = rt.frame;
    raise(s);
  }
}

function dropAt(rt: Runtime, index: number): void {
  const [dropped] = rt.entries.splice(index, 1);
  if (dropped) rt.total -= dropped.cost;
}

export function spawn(rt: Runtime, entry: Entry, limit = FAR): void {
  let own = 0;
  for (const e of rt.entries) if (e.owner === entry.owner) own += e.cost;
  while (own > 0 && own + entry.cost > limit) {
    const index = rt.entries.findIndex((e) => e.owner === entry.owner);
    own -= rt.entries[index]?.cost ?? own;
    dropAt(rt, index);
  }
  // Oldest first, from the same binding before any other, so a busy trail
  // cannot remove another binding's effects.
  while (rt.entries.length > 0 && rt.total + entry.cost > rt.budget) {
    let index = rt.entries.findIndex((e) => e.owner === entry.owner);
    if (index === -1) index = 0;
    dropAt(rt, index);
  }
  rt.entries.push(entry);
  rt.total += entry.cost;
  start(rt);
}

export function removeOwner(rt: Runtime, owner: number): void {
  rt.entries = rt.entries.filter((e) => {
    if (e.owner !== owner) return true;
    rt.total -= e.cost;
    return false;
  });
}

function start(rt: Runtime): void {
  if (rt.frame !== null) return;
  const clock = getClock();
  rt.last = clock.now();
  rt.frame = clock.request((time) => tick(rt, time));
}

/** Ends the loop and frees the canvas. Removes it when no binding is left. */
export function settle(rt: Runtime): void {
  if (rt.entries.length > 0) return;
  if (rt.frame !== null) {
    getClock().cancel(rt.frame);
    rt.frame = null;
  }
  if (rt.bindings === 0) destroy(rt.stage);
  else release(rt.stage);
}

function tick(rt: Runtime, time: number): void {
  rt.frame = null;
  const dt = Math.min(Math.max(time - rt.last, 0), MAX_DT);
  rt.last = time;

  // Hot path: this runs every frame for every live effect, so nothing here
  // allocates per entry. The list is compacted in place and the dirty box is
  // four numbers.
  // One effect that throws must not stop the loop for every other one, so a
  // failing entry is dropped and the frame goes on.
  const list = rt.entries;
  let kept = 0;
  for (const e of list) {
    let alive = false;
    try {
      alive = e.instance.step(dt);
    } catch (error) {
      warn(`an effect threw and was removed: ${String(error)}`);
    }
    if (alive) list[kept++] = e;
    else rt.total -= e.cost;
  }
  list.length = kept;

  if (kept === 0) {
    settle(rt);
    return;
  }

  const s = rt.stage;
  const g = s.g;
  if (g && s.allocated) {
    const { dpr } = s;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const d = s.dirty;
    if (d) {
      // Antialiased edges can spill a pixel past a bound.
      g.clearRect(d.x - 2, d.y - 2, d.width + 4, d.height + 4);
    }
    let x0 = FAR;
    let y0 = FAR;
    let x1 = -FAR;
    let y1 = -FAR;
    // Read once per frame and only when a burst needs it: reading the scroll
    // position forces a layout when the page has pending changes.
    let sx: number | undefined;
    let sy = 0;
    kept = 0;
    for (const e of list) {
      let ox = 0;
      let oy = 0;
      if (e.scrolls) {
        if (sx === undefined) {
          sx = window.scrollX;
          sy = window.scrollY;
        }
        ox = e.scrollX - sx;
        oy = e.scrollY - sy;
      }
      let ok = true;
      // Not finite until bounds() returns, so a throw clears the whole view.
      let bx = FAR;
      let by = 0;
      let bw = 0;
      let bh = 0;
      g.save();
      try {
        g.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
        e.instance.draw(g);
        ({ x: bx, y: by, width: bw, height: bh } = e.instance.bounds());
      } catch (error) {
        ok = false;
        rt.total -= e.cost;
        warn(`an effect threw and was removed: ${String(error)}`);
      } finally {
        g.restore();
      }
      if (ok) list[kept++] = e;
      // After a throw, what was painted is unknown. A box with NaN in it
      // would turn the whole clear into a no-op for every effect. Both clear
      // the whole view.
      if (!Number.isFinite(bx + by + bw + bh)) {
        bx = -ox;
        by = -oy;
        bw = window.innerWidth;
        bh = window.innerHeight;
      }
      // An empty box (a stream with nothing to draw yet) adds nothing to the clear.
      if (bw <= 0 && bh <= 0) continue;
      x0 = Math.min(x0, bx + ox);
      y0 = Math.min(y0, by + oy);
      x1 = Math.max(x1, bx + ox + bw);
      y1 = Math.max(y1, by + oy + bh);
    }
    // One object per frame, not one per entry.
    s.dirty =
      x0 > x1 ? null : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    list.length = kept;
  }

  rt.frame = getClock().request((next) => tick(rt, next));
}
