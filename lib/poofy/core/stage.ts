import type { Rect } from "./types";

export const MAX_DPR = 2;

export interface StageState {
  canvas: HTMLCanvasElement | null;
  g: CanvasRenderingContext2D | null;
  dpr: number;
  width: number;
  height: number;
  allocated: boolean;
  /** Union of what the last frame painted, in CSS pixels. */
  dirty: Rect | null;
  popover: boolean;
  /** The frame id of the last top-layer check. */
  checked: number | null;
  cleanup: (() => void) | null;
}

export function createStageState(): StageState {
  return {
    canvas: null,
    g: null,
    dpr: 1,
    width: 0,
    height: 0,
    allocated: false,
    dirty: null,
    popover: false,
    checked: null,
    cleanup: null,
  };
}

function readDpr(): number {
  return Math.min(window.devicePixelRatio || 1, MAX_DPR);
}

/**
 * The large viewport height does not change when a mobile URL bar shows or
 * hides, so scrolling does not reallocate the canvas.
 */
function readHeight(): number {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;top:0;width:0;height:100lvh;visibility:hidden";
  document.body.appendChild(probe);
  const lvh = probe.offsetHeight;
  probe.remove();
  return Math.max(lvh, window.innerHeight);
}

const CANVAS_STYLE =
  "position:fixed;top:0;left:0;right:auto;bottom:auto;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none;z-index:2147483647;max-width:none;max-height:none";

export function ensureCanvas(s: StageState): void {
  if (s.canvas) {
    // A page that swaps <body> on navigation (Turbo, htmx) detaches the canvas.
    if (!s.canvas.isConnected) {
      document.body.appendChild(s.canvas);
      if (s.popover) s.canvas.showPopover();
    }
    return;
  }
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = CANVAS_STYLE;
  s.popover = typeof canvas.showPopover === "function";
  if (s.popover) canvas.setAttribute("popover", "manual");
  document.body.appendChild(canvas);
  if (s.popover) canvas.showPopover();
  s.canvas = canvas;
  s.g = canvas.getContext("2d");

  const onResize = () => {
    if (s.allocated) allocate(s, true);
  };
  window.addEventListener("resize", onResize, { passive: true });

  // A resolution query matches one DPR only, so it is registered again after each change.
  let query: MediaQueryList | null = null;
  const onDpr = () => {
    watchDpr();
    if (s.allocated) allocate(s, true);
  };
  const watchDpr = () => {
    query?.removeEventListener("change", onDpr);
    query = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    query.addEventListener("change", onDpr);
  };
  watchDpr();

  s.cleanup = () => {
    window.removeEventListener("resize", onResize);
    query?.removeEventListener("change", onDpr);
  };
}

/** Gives the canvas a backing store. A no-op when the size is unchanged, unless forced to check. */
export function allocate(s: StageState, recheck = false): void {
  const canvas = s.canvas;
  if (!canvas || (s.allocated && !recheck)) return;
  const dpr = readDpr();
  const width = window.innerWidth;
  const height = readHeight();
  if (s.allocated && dpr === s.dpr && width === s.width && height === s.height)
    return;
  s.dpr = dpr;
  s.width = width;
  s.height = height;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  // Setting the size also clears the bitmap.
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  s.allocated = true;
  s.dirty = null;
}

/** Frees the backing store while idle. A full-viewport canvas at DPR 2 can hold tens of MB. */
export function release(s: StageState): void {
  if (!s.canvas || !s.allocated) return;
  s.canvas.width = 0;
  s.canvas.height = 0;
  s.allocated = false;
  s.dirty = null;
}

export function destroy(s: StageState): void {
  s.cleanup?.();
  // Frees the backing store now. A detached canvas keeps it until the next
  // garbage collection, and quick stop and start cycles can pile them up.
  release(s);
  s.canvas?.remove();
  Object.assign(s, createStageState());
}

// One query per selector: a selector list with one unknown member throws as
// a whole, and a popover polyfill can lack either pseudo-class.
function otherTopLayerOpen(canvas: HTMLCanvasElement): boolean {
  for (const selector of [":modal", ":popover-open"]) {
    try {
      for (const el of document.querySelectorAll(selector)) {
        if (el !== canvas) return true;
      }
    } catch {
      // The engine does not know this selector.
    }
  }
  return false;
}

/** Moves the canvas above a dialog or popover that opened after it. */
export function raise(s: StageState): void {
  const canvas = s.canvas;
  if (!canvas || !s.popover || !otherTopLayerOpen(canvas)) return;
  canvas.hidePopover();
  canvas.showPopover();
}
