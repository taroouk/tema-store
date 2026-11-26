"use server";

import { updateTag } from "next/cache";
import { z } from "zod";

import { audit } from "@/lib/admin/audit";
import { requireAdmin } from "@/lib/auth/session";
import { CATALOG_TAG } from "@/lib/catalog";
import { prisma } from "@/lib/prisma/client";

const Input = z.object({
  variantId: z.string().uuid(),
  stock: z.number().int().min(0).max(1_000_000),
  expected: z.number().int(),
});

export type SetStockResult = { ok: true } | { ok: false; current: number };

/**
 * Sets the stock of one size, only if it still equals `expected`, the number the admin was looking at.
 * Otherwise returns the current number and writes nothing. Throws on bad input so the client can roll back.
 */
export async function setVariantStock(variantId: string, stock: number, expected: number): Promise<SetStockResult> {
  const admin = await requireAdmin("catalog:write");
  const input = Input.parse({ variantId, stock, expected });

  const result = await prisma.$transaction(async (tx) => {
    const changed = await tx.productVariant.updateMany({
      where: { id: input.variantId, stock: input.expected },
      data: { stock: input.stock },
    });
    const now = await tx.productVariant.findUnique({
      where: { id: input.variantId },
      select: { stock: true, size: true, productId: true, product: { select: { name: true } } },
    });
    if (!now) throw new Error("That size no longer exists");
    // Already at the requested number (e.g. a repeated request): nothing to do or to report.
    if (changed.count !== 1) return now.stock === input.stock ? ("unchanged" as const) : { current: now.stock };
    if (input.expected === input.stock) return "unchanged" as const;
    await audit(
      admin,
      { action: "stock", entity: "Product", entityId: now.productId, summary: `Stock "${now.product.name}" / ${now.size}: ${input.expected} → ${input.stock}` },
      tx
    );
    return "saved" as const;
  });

  if (typeof result === "object") return { ok: false, current: result.current };
  if (result === "saved") updateTag(CATALOG_TAG);
  return { ok: true };
}
