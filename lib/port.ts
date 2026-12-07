/**
 * Port plumbing shared by every extension context.
 *
 * Chrome sets one `chrome.runtime.lastError` slot per dispatched event, and it
 * sets it for *expected* teardowns too: a port whose page entered the
 * back/forward cache, a `sendMessage` with no live receiver, a message sent to
 * a port that is already gone. Any event that ends without reading the slot is
 * reported as `Unchecked runtime.lastError` in the extension's error list,
 * which is noise a user cannot act on.
 *
 * Reading the slot is also what clears it, so the rule for every event handler
 * that can fail this way — every `port.onDisconnect` in particular — is to read
 * it exactly once, even when the reason does not change its plan.
 */
export function consumeRuntimeLastError(): string | undefined {
  // Some contexts (docs without extension APIs, a page that outlived an
  // extension reload) have no `chrome` at all; the access itself must be safe.
  if (typeof chrome === 'undefined' || !chrome.runtime) return undefined;
  try {
    return chrome.runtime.lastError?.message;
  } catch {
    return undefined;
  }
}
