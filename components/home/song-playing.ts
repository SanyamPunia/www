import { useSyncExternalStore } from "react";

/*
 * Whether a song is playing, for the parts of the home page that are not the
 * disc. `NowPlayingDisc` owns the poll and writes here, and the mascot reads it
 * to dance. A module store and not a second fetch, so the two cannot disagree
 * and the route is polled once.
 */

let playing = false;
const listeners = new Set<() => void>();

export function setSongPlaying(next: boolean): void {
  if (next === playing) return;
  playing = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useSongPlaying(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => playing,
    () => false,
  );
}
