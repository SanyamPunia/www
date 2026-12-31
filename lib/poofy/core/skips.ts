import { forcedColors, prefersReducedMotion } from "./media";
import type { SkipRules } from "./types";

export const DEFAULT_SKIPS: SkipRules = {
  modifiers: true,
  defaultPrevented: true,
  selection: true,
  reducedMotion: true,
  forcedColors: true,
};

export function shouldSkip(
  event: Event,
  rules: SkipRules,
  allowCtrl = false,
): boolean {
  if (
    rules.modifiers &&
    event instanceof MouseEvent &&
    ((event.ctrlKey && !allowCtrl) || event.metaKey || event.altKey)
  ) {
    return true;
  }
  if (rules.defaultPrevented && event.defaultPrevented) return true;
  if (rules.selection) {
    const selection = getSelection();
    if (selection && !selection.isCollapsed) return true;
  }
  if (rules.reducedMotion && prefersReducedMotion()) return true;
  if (rules.forcedColors && forcedColors()) return true;
  return false;
}
