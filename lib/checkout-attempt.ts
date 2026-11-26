/**
 * The browser's key for the current checkout attempt. It survives reloads, so pressing "Place order"
 * again after a lost reply is recognised as the same order. Cleared once the outcome is known.
 */
const STORAGE_KEY = "tema_checkout_attempt";
const MAX_AGE_MS = 24 * 60 * 60_000;

let memory: { key: string; at: number } | null = null;

export function checkoutAttemptKey(now = Date.now()): string | undefined {
  let saved = memory;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") ?? memory;
  } catch {
    /* storage unavailable or unreadable: keep the in-memory copy */
  }
  if (!saved?.key || !(now - saved.at < MAX_AGE_MS)) {
    if (typeof crypto?.randomUUID !== "function") return undefined; // very old browser: no protection
    saved = { key: crypto.randomUUID(), at: now };
  }
  memory = saved;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    /* in-memory only */
  }
  return saved.key;
}

export function clearCheckoutAttempt() {
  memory = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nothing stored */
  }
}
