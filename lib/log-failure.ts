/**
 * One safe server log line for a failed operation: only the error's class and code.
 * Messages are left out because database errors can name hosts and users.
 */
export function logFailure(scope: string, error: unknown) {
  const e = (error ?? {}) as { name?: unknown; code?: unknown };
  const safe = (v: unknown) => (typeof v === "string" && /^[A-Za-z0-9_]{1,60}$/.test(v) ? v : undefined);
  console.error(`[${scope}] failed: ${[safe(e.name) ?? "Error", safe(e.code)].filter(Boolean).join(" ")}`);
}
