/** When autosave should send. Pure functions, so the timing rules are easy to test. */

export const DEBOUNCE_MS = 800; // wait for a pause in typing
export const MIN_GAP_MS = 3_000; // throttle: at most one autosave per 3s
export const MAX_WAIT_MS = 10_000; // someone who never pauses still gets saved
const RETRY_BASE_MS = 2_000;
const RETRY_MAX_MS = 60_000;

export function autosaveDelay(t: { now: number; dirtySince: number; notBefore: number }) {
  const debounced = Math.min(DEBOUNCE_MS, t.dirtySince + MAX_WAIT_MS - t.now);
  return Math.max(0, debounced, t.notBefore - t.now);
}

/**
 * Exponential backoff, randomised so that many clients don't all retry at the same
 * instant after an outage. Never sooner than the server asked for.
 */
export function retryDelay(failures: number, retryAfterSeconds = 0, random = Math.random()) {
  const ceiling = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** (failures - 1));
  const backoff = ceiling / 2 + (ceiling / 2) * random;
  return retryAfterSeconds > 0 ? retryAfterSeconds * 1000 + backoff : backoff;
}
