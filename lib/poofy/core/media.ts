export function prefersReducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function forcedColors(): boolean {
  return matchMedia("(forced-colors: active)").matches;
}
