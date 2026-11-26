import "server-only";

import type { Prisma } from "@prisma/client";

/**
 * An order holds its reserved stock and coupon use exactly while it is NOT in one of these statuses.
 * Moving in releases them; moving out must reserve them again.
 */
const RELEASED_STATUSES = ["CANCELLED", "REFUNDED"];
export const holdsStock = (status: string) => !RELEASED_STATUSES.includes(status);

/** An order change that must not happen. The message is safe to show to the admin. */
export class OrderChangeError extends Error {}

type StockLine = { variantId: string | null; quantity: number };

/** One order of row updates for everyone, so two order changes can't deadlock each other. */
const byVariant = <T extends StockLine>(items: T[]) =>
  [...items].sort((a, b) => String(a.variantId).localeCompare(String(b.variantId)));

/**
 * Gives an order's reserved stock back and frees its coupon use. Call it exactly once, when an order
 * moves into CANCELLED/REFUNDED, inside a transaction that has already claimed the order.
 */
export async function releaseOrderStock(
  tx: Prisma.TransactionClient,
  order: { items: StockLine[]; couponCode: string | null }
) {
  for (const item of byVariant(order.items)) {
    if (!item.variantId) continue;
    await tx.productVariant.update({ where: { id: item.variantId }, data: { stock: { increment: item.quantity } } });
  }
  if (order.couponCode) {
    await tx.$executeRaw`UPDATE "Coupon" SET "usedCount" = GREATEST("usedCount" - 1, 0) WHERE "code" = ${order.couponCode}`;
  }
}

/**
 * Takes the stock and coupon use again when a cancelled/refunded order is reactivated. All or nothing:
 * it throws if anything is unavailable, and the caller's transaction rolls back. The order keeps the
 * prices and discount it was given, so coupon dates and on/off state are not checked again.
 */
export async function reserveOrderStock(
  tx: Prisma.TransactionClient,
  order: { items: (StockLine & { name: string; size: string })[]; couponCode: string | null }
) {
  for (const item of byVariant(order.items)) {
    const label = `"${item.name}" (size ${item.size})`;
    if (!item.variantId) {
      throw new OrderChangeError(`This order can't be reactivated: ${label} no longer exists in the catalog.`);
    }
    // Atomic: only succeeds if enough stock is still there.
    const taken = await tx.productVariant.updateMany({
      where: { id: item.variantId, stock: { gte: item.quantity } },
      data: { stock: { decrement: item.quantity } },
    });
    if (taken.count !== 1) {
      throw new OrderChangeError(`This order can't be reactivated: not enough stock for ${label}, ${item.quantity} needed.`);
    }
  }
  if (order.couponCode) {
    const used = await tx.$executeRaw`UPDATE "Coupon" SET "usedCount" = "usedCount" + 1 WHERE "code" = ${order.couponCode} AND ("maxUses" IS NULL OR "usedCount" < "maxUses")`;
    // A deleted coupon has no counter to keep. An existing one must still have a free use.
    if (used !== 1 && (await tx.coupon.findUnique({ where: { code: order.couponCode }, select: { id: true } }))) {
      throw new OrderChangeError(`This order can't be reactivated: coupon ${order.couponCode} has no uses left.`);
    }
  }
}
