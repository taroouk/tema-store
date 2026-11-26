"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { logFailure } from "@/lib/log-failure";
import { findOrderByContact } from "@/lib/orders/lookup";
import { prisma } from "@/lib/prisma/client";
import { publishAdminEvent } from "@/lib/realtime";
import { rateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const PROOF_BUCKET = "payment-proofs";
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const Ref = z.object({
  number: z.coerce.number().int().positive().max(2_000_000_000),
  contact: z.string().trim().min(3).max(200),
});

const UNAVAILABLE = "We couldn't process your screenshot right now. Please try again in a few minutes.";

/** The order number + the email/phone used at checkout together act as the customer's proof of ownership. */
async function findTransferOrder(input: unknown) {
  const ref = Ref.safeParse(input);
  if (!ref.success) return null;
  const order = await findOrderByContact(ref.data.number, ref.data.contact);
  if (!order || !["INSTAPAY", "WALLET"].includes(order.paymentMethod)) return null;
  if (order.paymentStatus === "PAID" || order.paymentStatus === "REFUNDED") return null;
  return { id: order.id, paymentStatus: order.paymentStatus };
}

export type ProofTicket =
  | { ok: true; path: string; token: string }
  | { ok: false; error: string };

/** One-time signed upload URL into a private bucket (the browser uploads directly to storage). */
export async function createProofTicket(input: { number: number; contact: string }, type: string, size: number): Promise<ProofTicket> {
  try {
    return await issueProofTicket(input, type, size);
  } catch (e) {
    logFailure("proof ticket", e);
    return { ok: false, error: UNAVAILABLE };
  }
}

async function issueProofTicket(input: { number: number; contact: string }, type: string, size: number): Promise<ProofTicket> {
  if (!(await rateLimit("proof", 10, 10 * 60_000))) return { ok: false, error: "Too many uploads. Please try again later." };

  const ext = TYPES[type];
  if (!ext) return { ok: false, error: "Upload a JPG, PNG or WebP screenshot." };
  if (!(size > 0) || size > MAX_BYTES) return { ok: false, error: "The image must be 5 MB or smaller." };

  const order = await findTransferOrder(input);
  if (!order) return { ok: false, error: "We couldn't find a transfer order matching those details." };

  const supabase = createAdminClient();
  const { error: bucketError } = await supabase.storage.createBucket(PROOF_BUCKET, {
    public: false,
    fileSizeLimit: MAX_BYTES,
    allowedMimeTypes: Object.keys(TYPES),
  });
  if (bucketError && !/already exists|duplicate/i.test(bucketError.message)) {
    return { ok: false, error: "Uploads are not available right now." };
  }

  const path = `orders/${order.id}/${randomUUID()}.${ext}`;
  const { data, error } = await supabase.storage.from(PROOF_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { ok: false, error: "Could not start the upload." };
  return { ok: true, path, token: data.token };
}

export async function attachPaymentProof(input: { number: number; contact: string }, path: string): Promise<{ ok: boolean; error?: string }> {
  try {
    return await attachUploadedProof(input, path);
  } catch (e) {
    logFailure("attach proof", e);
    return { ok: false, error: UNAVAILABLE };
  }
}

async function attachUploadedProof(input: { number: number; contact: string }, path: string): Promise<{ ok: boolean; error?: string }> {
  if (!(await rateLimit("proof-attach", 10, 10 * 60_000))) return { ok: false, error: "Too many attempts." };

  const order = await findTransferOrder(input);
  // The path must live under this order's own folder, so nobody can attach someone else's file.
  if (!order || typeof path !== "string" || !path.startsWith(`orders/${order.id}/`) || path.includes("..")) {
    return { ok: false, error: "We couldn't attach that file to your order." };
  }

  // Only record a screenshot that really arrived in storage.
  const folder = `orders/${order.id}`;
  const name = path.slice(folder.length + 1);
  const { data: files, error: listError } = await createAdminClient().storage.from(PROOF_BUCKET).list(folder, { search: name, limit: 10 });
  if (listError) {
    logFailure("verify proof upload", listError);
    return { ok: false, error: UNAVAILABLE };
  }
  if (!name || !files?.some((f) => f.name === name)) {
    return { ok: false, error: "The screenshot didn't finish uploading. Please upload it again." };
  }

  // Conditional UPDATE: the check above can be out of date by now. A payment confirmed or refunded
  // in the meantime must not go back to "awaiting verification".
  const attached = await prisma.order.updateMany({
    where: { id: order.id, paymentStatus: { in: ["UNPAID", "AWAITING_VERIFICATION", "FAILED"] } },
    data: { paymentProof: path, paymentStatus: "AWAITING_VERIFICATION" },
  });
  if (attached.count !== 1) {
    return { ok: false, error: "This order's payment was just updated, so the screenshot wasn't attached. Refresh the page to see its status." };
  }
  revalidatePath("/admin/orders");
  after(() =>
    publishAdminEvent({
      type: "payment.proof",
      scope: "orders",
      title: `Payment proof for order #${input.number}`,
      body: "Waiting for your confirmation",
      href: `/admin/orders/${order.id}`,
    })
  );
  return { ok: true };
}
