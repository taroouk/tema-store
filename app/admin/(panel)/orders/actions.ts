"use server";

import type { OrderStatus, Prisma } from "@prisma/client";
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { audit } from "@/lib/admin/audit";
import { withMessage } from "@/lib/admin/format";
import { CATALOG_TAG } from "@/lib/catalog";
import { requireAdmin } from "@/lib/auth/session";
import { logFailure } from "@/lib/log-failure";
import { notifyOrderStatus, type StatusEvent } from "@/lib/notify";
import { holdsStock, OrderChangeError, releaseOrderStock, reserveOrderStock } from "@/lib/orders/release";
import { prisma } from "@/lib/prisma/client";

const Status = z.enum(["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED", "REFUNDED"]);

const Update = z.object({
  status: Status,
  paymentStatus: z.enum(["UNPAID", "AWAITING_VERIFICATION", "PAID", "REFUNDED", "FAILED"]),
  internalNote: z.string().max(2000).optional(),
});

const ORDER_CHANGED = "This order was changed by someone else. Nothing was saved. Check it and try again.";
const TRANSACTION = { maxWait: 15_000, timeout: 20_000 };

/**
 * Must be the first write of every transaction that moves an order's stock. This single conditional
 * UPDATE succeeds only while the order still has `status` (and, when `updatedAt` is given, has not
 * been written at all since that version), and locks its row until the transaction ends. A competing
 * request waits, then matches no row and changes nothing.
 */
async function claimOrder(tx: Prisma.TransactionClient, id: string, status: OrderStatus, updatedAt?: Date) {
  const claim = await tx.order.updateMany({ where: { id, status, ...(updatedAt && { updatedAt }) }, data: { status } });
  if (claim.count !== 1) throw new OrderChangeError(ORDER_CHANGED);
  // Read after the claim, so these values can't be a stale copy of the status.
  return tx.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
}

export async function updateOrder(id: string, formData: FormData) {
  const admin = await requireAdmin("orders:manage");
  const back = `/admin/orders/${id}`;
  const parsed = Update.safeParse({
    status: formData.get("status"),
    paymentStatus: formData.get("paymentStatus"),
    // A submitted empty note clears it; a form without the field leaves it alone.
    internalNote: formData.get("internalNote") ?? undefined,
  });
  if (!parsed.success) redirect(withMessage(back, "error", "Invalid input"));
  // The status and version the admin was looking at. Without this check an out-of-date tab could
  // reactivate an order, or put back an older payment status or note. Every write bumps `updatedAt`.
  const seen = Status.safeParse(formData.get("expectedStatus"));
  const version = z.iso.datetime().safeParse(formData.get("expectedUpdatedAt"));
  if (!seen.success || !version.success) redirect(withMessage(back, "error", "Reload the page and try again."));

  let event: StatusEvent | null = null;
  let recipient: { id: string; number: number; email: string | null; customerName: string } | null = null;
  let refused: string | null = null;

  try {
    await prisma.$transaction(async (tx) => {
      const order = await claimOrder(tx, id, seen.data, new Date(version.data));

      // Release when the order stops holding stock; reserve again when it is reactivated.
      if (holdsStock(order.status) && !holdsStock(parsed.data.status)) await releaseOrderStock(tx, order);
      else if (!holdsStock(order.status) && holdsStock(parsed.data.status)) await reserveOrderStock(tx, order);

      if (parsed.data.status !== order.status && ["SHIPPED", "DELIVERED", "CANCELLED"].includes(parsed.data.status)) {
        event = parsed.data.status as StatusEvent;
      } else if (parsed.data.paymentStatus === "PAID" && order.paymentStatus !== "PAID") {
        event = "PAYMENT_CONFIRMED";
      }
      recipient = { id: order.id, number: order.number, email: order.email, customerName: order.customerName };

      await tx.order.update({
        where: { id },
        data: { ...parsed.data, internalNote: parsed.data.internalNote === "" ? null : parsed.data.internalNote, paidAt: parsed.data.paymentStatus === "PAID" ? (order.paidAt ?? new Date()) : order.paidAt },
      });
      await audit(
        admin,
        {
          action: "update",
          entity: "Order",
          entityId: id,
          summary: `Order #${order.number}: ${order.status} → ${parsed.data.status}, payment ${parsed.data.paymentStatus}`,
        },
        tx
      );
    }, TRANSACTION);
  } catch (e) {
    if (!(e instanceof OrderChangeError)) throw e;
    refused = e.message;
  }
  if (refused) redirect(withMessage(back, "error", refused));

  if (event && recipient) {
    const [r, e] = [recipient, event];
    after(() => notifyOrderStatus(r, e).catch((err) => logFailure("notify status", err)));
  }

  updateTag(CATALOG_TAG);
  revalidatePath("/admin/orders");
  redirect(withMessage(back, "ok", "Order updated"));
}

/** Payment states a confirmation may move to PAID (the same ones the order page shows the button for). */
const CONFIRMABLE_PAYMENT = ["UNPAID", "AWAITING_VERIFICATION", "FAILED"] as const;
const NOT_CONFIRMABLE =
  "Payment was not confirmed and nothing was changed: the order is no longer pending, or its payment is already settled. Check the order. For an order that isn't pending, use Payment status under Fulfilment.";

/**
 * Marks a transfer as received and moves a PENDING order to CONFIRMED. The check and the write are one
 * conditional UPDATE, so a delayed or repeated confirmation can never revive a cancelled or refunded
 * order (whose stock was already given back). Stock and coupons are not touched: both states hold them.
 */
export async function confirmPayment(id: string) {
  const admin = await requireAdmin("orders:manage");
  const back = `/admin/orders/${id}`;

  const order = await prisma.$transaction(async (tx) => {
    const confirmed = await tx.order.updateMany({
      where: { id, status: "PENDING", paymentStatus: { in: [...CONFIRMABLE_PAYMENT] } },
      data: { status: "CONFIRMED", paymentStatus: "PAID", paidAt: new Date() },
    });
    if (confirmed.count !== 1) return null;
    // Our update holds the row lock until commit, so this is the order exactly as confirmed.
    const row = await tx.order.findUniqueOrThrow({ where: { id } });
    await audit(
      admin,
      { action: "payment", entity: "Order", entityId: id, summary: `Order #${row.number}: payment confirmed (${row.paymentMethod}, ref ${row.paymentReference ?? "n/a"})` },
      tx
    );
    return row;
  }, TRANSACTION);
  if (!order) redirect(withMessage(back, "error", NOT_CONFIRMABLE));

  // Only after the commit: a rolled-back confirmation must not email the customer.
  after(() => notifyOrderStatus(order, "PAYMENT_CONFIRMED").catch((err) => logFailure("notify payment", err)));
  revalidatePath("/admin/orders");
  redirect(withMessage(back, "ok", "Payment confirmed"));
}

/** Payment states "Not received" may move to FAILED. PAID and REFUNDED are settled and never overwritten. */
const REJECTABLE_PAYMENT = ["UNPAID", "AWAITING_VERIFICATION"] as const;

/** The transfer could not be found / doesn't match: flag it so support can follow up. */
export async function rejectPayment(id: string) {
  const admin = await requireAdmin("orders:manage");
  const back = `/admin/orders/${id}`;

  const rejected = await prisma.$transaction(async (tx) => {
    // One conditional UPDATE: a delayed click can't undo a payment settled in the meantime.
    const claim = await tx.order.updateMany({
      where: { id, paymentStatus: { in: [...REJECTABLE_PAYMENT] } },
      data: { paymentStatus: "FAILED" },
    });
    if (claim.count !== 1) return false;
    const order = await tx.order.findUniqueOrThrow({ where: { id } });
    await audit(admin, { action: "payment", entity: "Order", entityId: id, summary: `Order #${order.number}: payment could not be verified` }, tx);
    return true;
  }, TRANSACTION);
  if (!rejected) {
    redirect(withMessage(back, "error", "Nothing was changed: this payment is already paid, refunded or marked as not received. Check the order."));
  }

  revalidatePath("/admin/orders");
  redirect(withMessage(back, "ok", "Payment marked as not received"));
}

/** Deletes an order for good. Stock is given back first unless the order was already cancelled/refunded. */
export async function deleteOrder(id: string) {
  const admin = await requireAdmin("orders:manage");
  let number = 0;
  let refused: string | null = null;

  try {
    await prisma.$transaction(async (tx) => {
      const current = await tx.order.findUnique({ where: { id }, select: { status: true } });
      if (!current) throw new OrderChangeError("This order was already deleted.");
      const order = await claimOrder(tx, id, current.status);
      if (holdsStock(order.status)) await releaseOrderStock(tx, order);
      await tx.order.delete({ where: { id } });
      number = order.number;
      await audit(admin, { action: "delete", entity: "Order", entityId: id, summary: `Deleted order #${order.number}` }, tx);
    }, TRANSACTION);
  } catch (e) {
    if (!(e instanceof OrderChangeError)) throw e;
    refused = e.message;
  }
  if (refused) redirect(withMessage("/admin/orders", "error", refused));

  updateTag(CATALOG_TAG);
  revalidatePath("/admin/orders");
  redirect(withMessage("/admin/orders", "ok", `Order #${number} deleted`));
}
