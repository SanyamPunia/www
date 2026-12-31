const NEEDS_PROBE = /var\(|currentcolor/i;

/**
 * Canvas cannot read `var(--x)` or `currentColor`. The probe sits inside the
 * element the event came from, so it inherits that element's color and
 * themes, and the browser computes the final color. One resolver lives for one emission, so each token costs one
 * style read at most.
 */
export function createColorResolver(scope: Element): (token: string) => string {
  const cache = new Map<string, string>();
  return (token) => {
    if (!NEEDS_PROBE.test(token)) return token;
    const hit = cache.get(token);
    if (hit !== undefined) return hit;
    // A computed color does not depend on `display`, and a probe with no box
    // never touches layout.
    const probe = document.createElement("span");
    probe.style.display = "none";
    probe.style.color = token;
    // A child of <input>, <textarea> or <video> has no computed color in
    // Chromium and Firefox, since it is not in their shadow tree, so retry on
    // the parent until one answers.
    let host: Element | null =
      scope === document.documentElement ? document.body : scope;
    let resolved = "";
    while (!resolved && host) {
      host.appendChild(probe);
      resolved = getComputedStyle(probe).color;
      probe.remove();
      host = host.parentElement;
    }
    cache.set(token, resolved);
    return resolved;
  };
}
