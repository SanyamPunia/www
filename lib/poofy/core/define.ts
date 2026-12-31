import type { Effect } from "./types";

/** Identity helper that infers the options type of an effect. */
export function defineEffect<O>(effect: Effect<O>): Effect<O> {
  return effect;
}
