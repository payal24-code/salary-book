/**
 * Tracks in-flight attendance / advance / correction writes. The OTA client
 * checks this so a bundle is never applied while an operator is saving data.
 */
let pending = 0;
const listeners = new Set();

function emit() {
  const value = pending > 0;
  listeners.forEach((listener) => listener(value));
}

export function beginOperation() {
  pending += 1;
  emit();
}

export function endOperation() {
  pending = Math.max(0, pending - 1);
  emit();
}

export function hasPendingOperations() {
  return pending > 0;
}

export function onPendingOperationsChange(listener) {
  listeners.add(listener);
  listener(pending > 0);
  return () => listeners.delete(listener);
}
