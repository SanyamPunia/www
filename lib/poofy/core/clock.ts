export interface Clock {
  now(): number;
  request(callback: (time: number) => void): number;
  cancel(id: number): void;
}

const frameClock: Clock = {
  now: () => performance.now(),
  request: (callback) => requestAnimationFrame(callback),
  cancel: (id) => cancelAnimationFrame(id),
};

let current: Clock = frameClock;

export function getClock(): Clock {
  return current;
}

/** Tests only. Pass nothing to go back to `requestAnimationFrame`. */
export function setClock(clock?: Clock): void {
  current = clock ?? frameClock;
}
