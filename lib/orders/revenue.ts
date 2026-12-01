import type { Prisma } from "@prisma/client";

/**
 * When an order's money counts in the admin figures: it has been delivered or paid, and it is not
 * cancelled or refunded. Every sales or "spent" number uses this one rule.
 */
export function isEarned(order: { status: string; paymentStatus: string }) {
  if (order.status === "CANCELLED" || order.status === "REFUNDED" || order.paymentStatus === "REFUNDED") return false;
  return order.status === "DELIVERED" || order.paymentStatus === "PAID";
}

/** The same rule as a database filter. */
export const EARNED_WHERE = {
  status: { notIn: ["CANCELLED", "REFUNDED"] },
  paymentStatus: { not: "REFUNDED" },
  OR: [{ status: "DELIVERED" }, { paymentStatus: "PAID" }],
} satisfies Prisma.OrderWhereInput;
