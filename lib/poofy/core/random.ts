export function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let current: () => number = Math.random;

export function getRandom(): () => number {
  return current;
}

/** Tests only. Pass nothing to go back to `Math.random`. */
export function setRandom(random?: () => number): void {
  current = random ?? Math.random;
}
