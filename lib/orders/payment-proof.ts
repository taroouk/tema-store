import "server-only";

import { logFailure } from "@/lib/log-failure";
import { createAdminClient } from "@/lib/supabase/admin";

export type PaymentProof =
  | { state: "none" }
  | { state: "ready"; url: string }
  /** A screenshot is recorded on the order, but it can't be shown right now. */
  | { state: "unavailable" };

const TIMEOUT_MS = 8_000;

export async function loadPaymentProof(path: string | null | undefined, timeoutMs = TIMEOUT_MS): Promise<PaymentProof> {
  if (!path) return { state: "none" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { data, error } = await Promise.race([
      createAdminClient().storage.from("payment-proofs").createSignedUrl(path, 600),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error("timed out"), { name: "TimeoutError" })), timeoutMs);
      }),
    ]);
    if (data?.signedUrl) return { state: "ready", url: data.signedUrl };
    logFailure("payment proof", error);
  } catch (e) {
    logFailure("payment proof", e);
  } finally {
    clearTimeout(timer);
  }
  return { state: "unavailable" };
}
