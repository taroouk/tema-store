import "server-only";

import { createHmac } from "node:crypto";

import type { Order, OrderItem } from "@prisma/client";

/**
 * Duplicate-safe checkout without a schema change: each checkout attempt has a random key made by the
 * browser, and the order's primary key is derived from it. The database then refuses a second order
 * for the same attempt, even when two requests run at once.
 *
 * Derived with a server secret, so a caller can't aim a key at some other order's id. Changing the
 * secret only means attempts made before the change are no longer recognised.
 */
export function orderIdForAttempt(attemptKey: string) {
  const secret = process.env.ORDER_TOKEN_SECRET || process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("ORDER_TOKEN_SECRET (or SUPABASE_SECRET_KEY) is not set");
  const h = createHmac("sha256", secret).update(`order-attempt:${attemptKey.toLowerCase()}`).digest("hex");
  // Formatted as a version 4 UUID so it passes the same validation as every other order id.
  const variant = ((parseInt(h[16], 16) & 3) | 8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export const colorSlug = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

type Submitted = {
  phone: string;
  email: string | null;
  customerName: string;
  paymentMethod: string;
  governorate: string;
  city: string;
  address: string;
  items: { productId: string; colorId: string; size: string; quantity: number }[];
};

function basket(lines: { key: string; quantity: number }[]) {
  const totals = new Map<string, number>();
  for (const l of lines) totals.set(l.key, (totals.get(l.key) ?? 0) + l.quantity);
  return JSON.stringify([...totals].sort(([a], [b]) => a.localeCompare(b)));
}

/** How a saved order relates to what is being submitted again under the same attempt key. */
export function compareAttempt(order: Order & { items: OrderItem[] }, sent: Submitted): "same" | "changed" | "other-customer" {
  if (order.phone !== sent.phone) return "other-customer";
  const address = (order.shippingAddress ?? {}) as Record<string, string>;
  const same =
    order.email === sent.email &&
    order.customerName === sent.customerName &&
    order.paymentMethod === sent.paymentMethod &&
    address.governorate === sent.governorate &&
    address.city === sent.city &&
    address.address === sent.address &&
    basket(order.items.map((i) => ({ key: `${i.productId}|${colorSlug(i.color)}|${i.size}`, quantity: i.quantity }))) ===
      basket(sent.items.map((i) => ({ key: `${i.productId}|${i.colorId}|${i.size}`, quantity: i.quantity })));
  return same ? "same" : "changed";
}
