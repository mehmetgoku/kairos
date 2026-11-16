/**
 * Hybrid Logical Clock. Gives a total order for changes across devices
 * even when wall clocks drift. Serialized form sorts lexicographically:
 *   <13-digit ms>-<5-digit counter>-<deviceId>
 */
export interface Hlc {
  ms: number;
  counter: number;
  device: string;
}

/** Default tolerance for clocks that look ahead of ours (strict; used by tests and local sanity checks). */
export const MAX_DRIFT_MS = 60_000;
/**
 * Tolerance when merging a clock received from another device. Phones are routinely minutes off,
 * and refusing to advance past such a value would make our next edits lose to older ones.
 * Only absurd values (a year ahead) are treated as corrupt.
 */
export const MAX_RECEIVE_DRIFT_MS = 366 * 86_400_000;

export function formatHlc(h: Hlc): string {
  return `${String(h.ms).padStart(13, "0")}-${String(h.counter).padStart(5, "0")}-${h.device}`;
}

export function parseHlc(s: string): Hlc {
  const m = /^(\d{13})-(\d{5})-(.+)$/.exec(s);
  if (!m) throw new Error(`Invalid HLC: ${s}`);
  return { ms: Number(m[1]), counter: Number(m[2]), device: m[3]! };
}

export function compareHlc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Local event: advance the clock. */
export function tickHlc(prev: Hlc, now: number): Hlc {
  const ms = Math.max(prev.ms, now);
  const counter = ms === prev.ms ? prev.counter + 1 : 0;
  return { ms, counter, device: prev.device };
}

/** Received remote timestamp: merge into local clock. */
export function receiveHlc(local: Hlc, remote: Hlc, now: number, maxDrift = MAX_DRIFT_MS): Hlc {
  if (remote.ms - now > maxDrift) {
    throw new Error("Remote clock too far ahead");
  }
  const ms = Math.max(local.ms, remote.ms, now);
  let counter: number;
  if (ms === local.ms && ms === remote.ms) counter = Math.max(local.counter, remote.counter) + 1;
  else if (ms === local.ms) counter = local.counter + 1;
  else if (ms === remote.ms) counter = remote.counter + 1;
  else counter = 0;
  return { ms, counter, device: local.device };
}
