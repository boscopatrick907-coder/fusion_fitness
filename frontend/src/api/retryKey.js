import { useRef } from "react";

/**
 * Request ids (`client_uuid`) for payments, so a retried request is never
 * recorded twice.
 *
 * Why: on a weak connection a payment can reach the server while the answer
 * is lost (timeout after 90 s). Staff then tap "Confirm" again. If the retry
 * carries the same id, the server returns the first payment instead of
 * recording a second one.
 *
 * Rule used here:
 * - same payload as the last unconfirmed attempt -> reuse its id (a retry);
 * - different payload (staff changed the plan, amount...) -> new id;
 * - after a success -> forget the id, so the next sale is a new payment.
 */
export function newRetryKey() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  // Fallback for very old browsers: RFC 4122 version 4 from getRandomValues.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Plain (non-React) version, used by the hook and by tests. */
export function createRetryKeys() {
  let last = null; // { signature, key } of the last attempt not yet confirmed

  return {
    keyFor(payload) {
      const signature = JSON.stringify(payload);
      if (!last || last.signature !== signature) {
        last = { signature, key: newRetryKey() };
      }
      return last.key;
    },
    confirmed() {
      last = null;
    },
  };
}

/** One set of request ids per form (per mutation hook instance). */
export function useRetryKeys() {
  const ref = useRef(null);
  if (ref.current === null) {
    ref.current = createRetryKeys();
  }
  return ref.current;
}
