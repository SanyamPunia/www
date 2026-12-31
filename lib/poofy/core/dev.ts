declare const process: { env: { NODE_ENV?: string } };

// Not `typeof process`: a bundler replaces `process.env.NODE_ENV` and leaves
// `typeof process` alone, which is "undefined" in a browser. Unbundled, the
// bare `process` throws, which means no bundler and so no dev build.
let dev = false;
try {
  dev = process.env.NODE_ENV !== "production";
} catch {}
export const DEV = dev;

export function warn(message: string): void {
  if (DEV) console.warn(`[poofy] ${message}`);
}
