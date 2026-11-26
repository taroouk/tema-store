import "server-only";

import { logFailure } from "@/lib/log-failure";

export const HEALTH_TIMEOUT_MS = 5_000;

let inFlight: Promise<boolean> | null = null;

async function ping() {
  // Imported here so missing or invalid configuration is reported as unhealthy instead of crashing the route.
  const { prisma } = await import("@/lib/prisma/client");
  await prisma.$queryRaw`SELECT 1`;
}

async function check(timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error("timed out"), { name: "TimeoutError" })), timeoutMs);
  });
  try {
    await Promise.race([ping(), timeout]);
    return true;
  } catch (e) {
    logFailure("health", e);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** True only if the database answers a query in time. Overlapping calls share one query. */
export function checkDatabase(timeoutMs = HEALTH_TIMEOUT_MS): Promise<boolean> {
  inFlight ??= check(timeoutMs).finally(() => {
    inFlight = null;
  });
  return inFlight;
}
