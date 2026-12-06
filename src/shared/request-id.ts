/**
 * Monotonic request identifier shared by every content-script feature.
 *
 * Content scripts are single bundles, so corrections, rewrites and suggestion
 * requests all draw from the same counter. A shared counter prevents an ID
 * collision between features from cancelling an unrelated in-flight request in
 * the service worker (cancellation is scoped by sender + request ID).
 */
let requestCounter = 0;

export function nextRequestId(): number {
  requestCounter += 1;
  return requestCounter;
}
