"use server";

import { sortSizes } from "@/lib/size-price";
import { Prisma } from "@prisma/client";
import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { audit } from "@/lib/admin/audit";
import { slugify, withMessage } from "@/lib/admin/format";
import { CATALOG_TAG } from "@/lib/catalog";
import { requireAdmin } from "@/lib/auth/session";
import { logFailure } from "@/lib/log-failure";
import { prisma } from "@/lib/prisma/client";
import { createAdminClient } from "@/lib/supabase/admin";

const money = z.preprocess(
  (v) => (v === "" || v == null ? undefined : v),
  z.coerce.number().min(0).max(10_000_000).optional()
);

const ProductInput = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z.string().trim().max(160).optional(),
  categoryId: z.string().uuid(),
  description: z.string().trim().min(1).max(5000),
  material: z.string().trim().max(500).optional(),
  careInstructions: z.string().trim().max(1000).optional(),
  metaTitle: z.string().trim().max(70).optional(),
  metaDescription: z.string().trim().max(170).optional(),
  price: z.coerce.number().min(0).max(10_000_000),
  priceLarge: money,
  priceKids7: money,
  priceKids10: money,
  compareAtPrice: money,
  costPrice: money,
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]),
  badge: z.enum(["NEW", "BEST_SELLER", "LIMITED", "SOLD_OUT"]).optional().or(z.literal("")),
  featured: z.boolean(),
});

function parseForm(formData: FormData) {
  const get = (k: string) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : undefined;
  };

  const input = ProductInput.safeParse({
    name: get("name"),
    slug: get("slug"),
    categoryId: get("categoryId"),
    description: get("description"),
    material: get("material") || undefined,
    careInstructions: get("careInstructions") || undefined,
    metaTitle: get("metaTitle") || undefined,
    metaDescription: get("metaDescription") || undefined,
    price: get("price"),
    priceLarge: get("priceLarge"),
    priceKids7: get("priceKids7"),
    priceKids10: get("priceKids10"),
    compareAtPrice: get("compareAtPrice"),
    costPrice: get("costPrice"),
    status: get("status"),
    badge: get("badge") ?? "",
    featured: formData.get("featured") === "on",
  });
  if (!input.success) return { error: input.error.issues[0].message + ` (${input.error.issues[0].path.join(".")})` };

  const images = (get("images") ?? "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [url, alt] = line.split("|").map((s) => s.trim());
      return { url, alt: alt ?? "" };
    });
  if (images.some((i) => !/^(https?:\/\/|\/)/.test(i.url))) {
    return { error: "Each image must be a URL or a /path, one per line" };
  }

  // Colors are not offered any more: every product has one hidden color (existing products keep theirs).
  const colors = [{ name: "Default", hex: "#000000" }];

  const sizes = [
    ...new Set(
      (get("sizes") ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    ),
  ];
  if (sizes.length === 0) return { error: "Add at least one size" };

  const intent = get("intent");
  const data = input.data;
  if (intent === "draft") data.status = "DRAFT";
  if (intent === "publish") data.status = "ACTIVE";
  if (data.status === "ACTIVE" && images.length === 0) {
    return { error: "Add at least one image before publishing (or save it as a draft)." };
  }
  return {
    data: {
      ...data,
      slug: slugify(data.slug || data.name),
      badge: data.badge || null,
      priceLarge: data.priceLarge ?? null,
      priceKids7: data.priceKids7 ?? null,
      priceKids10: data.priceKids10 ?? null,
      // Empty fields must clear the stored value, not be skipped.
      material: data.material ?? null,
      careInstructions: data.careInstructions ?? null,
      metaTitle: data.metaTitle ?? null,
      metaDescription: data.metaDescription ?? null,
    },
    images,
    colors,
    sizes: sortSizes(sizes),
    initialStock: Math.max(0, Number(get("initialStock") ?? 0) || 0),
  };
}

/** A position ahead of every existing product, so new products show first in the store. */
async function frontPosition() {
  const first = await prisma.product.aggregate({ _min: { position: true } });
  return (first._min.position ?? 0) - 1;
}

const skuFor = (slug: string, color: string, size: string) =>
  (color === "Default" ? `${slug}-${size}` : `${slug}-${color}-${size}`).toUpperCase().replace(/[^A-Z0-9]+/g, "-");

const TRANSACTION = { maxWait: 15_000, timeout: 20_000 };
class StaleStockError extends Error {}

function dbError(e: unknown, back: string): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    redirect(withMessage(back, "error", "Slug or SKU already exists. Choose a different slug."));
  }
  throw e;
}

export async function createProduct(formData: FormData) {
  const admin = await requireAdmin("catalog:write");
  const parsed = parseForm(formData);
  if ("error" in parsed) redirect(withMessage("/admin/products/new", "error", parsed.error!));

  const { data, images, colors, sizes, initialStock } = parsed;
  let id: string;
  try {
    const position = await frontPosition();
    id = await prisma.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: {
        ...data,
        position,
        publishedAt: data.status === "ACTIVE" ? new Date() : null,
        images: { create: images.map((img, i) => ({ ...img, sortOrder: i })) },
        variants: {
          create: colors.flatMap((c, ci) =>
            sizes.map((s, si) => ({
              sku: skuFor(data.slug, c.name, s),
              colorName: c.name,
              colorHex: c.hex,
              size: s,
              stock: initialStock,
              position: ci * sizes.length + si,
            }))
          ),
        },
      },
    });
    await audit(admin, { action: "create", entity: "Product", entityId: product.id, summary: `Created product "${data.name}"` }, tx);
    return product.id;
    }, TRANSACTION);
  } catch (e) {
    dbError(e, "/admin/products/new");
  }

  updateTag(CATALOG_TAG);
  revalidatePath("/admin/products");
  redirect(withMessage(`/admin/products/${id}`, "ok", "Product created"));
}

export async function updateProduct(id: string, formData: FormData) {
  const admin = await requireAdmin("catalog:write");
  const back = `/admin/products/${id}`;
  const parsed = parseForm(formData);
  if ("error" in parsed) redirect(withMessage(back, "error", parsed.error!));

  const { data, images, colors, sizes } = parsed;
  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.product.findUniqueOrThrow({
        where: { id },
        include: { variants: true },
      });

      await tx.product.update({
        where: { id },
        data: {
          ...data,
          publishedAt:
            data.status === "ACTIVE" ? (existing.publishedAt ?? new Date()) : existing.publishedAt,
        },
      });

      await tx.productImage.deleteMany({ where: { productId: id } });
      await tx.productImage.createMany({
        data: images.map((img, i) => ({ ...img, sortOrder: i, productId: id })),
      });

      // Sync variants with sizes: keep existing stock, add new sizes, drop removed ones. A product keeps
      // the color(s) it already has (none are shown any more), so editing never loses stock.
      const kept = [...new Map(existing.variants.map((v) => [v.colorName, { name: v.colorName, hex: v.colorHex }])).values()];
      const wanted = (kept.length ? kept : colors).flatMap((c) => sizes.map((s) => ({ c, s })));
      const key = (color: string, size: string) => `${color}__${size}`;
      const wantedKeys = new Set(wanted.map(({ c, s }) => key(c.name, s)));
      const have = new Map(existing.variants.map((v) => [key(v.colorName, v.size), v]));

      const removed = existing.variants.filter((v) => !wantedKeys.has(key(v.colorName, v.size)));
      if (removed.length) {
        await tx.productVariant.deleteMany({ where: { id: { in: removed.map((v) => v.id) } } });
      }
      for (const [i, { c, s }] of wanted.entries()) {
        const current = have.get(key(c.name, s));
        if (current) {
          await tx.productVariant.update({
            where: { id: current.id },
            data: { colorHex: c.hex, position: i },
          });
        } else {
          await tx.productVariant.create({
            data: {
              productId: id,
              sku: skuFor(data.slug, c.name, s),
              colorName: c.name,
              colorHex: c.hex,
              size: s,
              position: i,
            },
          });
        }
      }
      await audit(admin, { action: "update", entity: "Product", entityId: id, summary: `Updated product "${data.name}"` }, tx);
    }, TRANSACTION);
  } catch (e) {
    dbError(e, back);
  }

  updateTag(CATALOG_TAG);
  revalidatePath("/admin/products");
  redirect(withMessage(back, "ok", "Product saved"));
}

export async function updateStock(id: string, formData: FormData) {
  const admin = await requireAdmin("catalog:write");
  const back = `/admin/products/${id}`;
  const valid = (n: number) => Number.isInteger(n) && n >= 0 && n <= 1_000_000;

  // Only sizes the admin actually changed are written, and only if stock still equals what they saw
  // (`was_`). Saving a page loaded before some orders must not hand their reserved stock back.
  const updates: { variantId: string; was: number; stock: number }[] = [];
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("stock_")) continue;
    const variantId = k.slice(6);
    const stock = String(v).trim() === "" ? NaN : Number(v);
    if (!valid(stock)) redirect(withMessage(back, "error", "Stock must be a whole number ≥ 0"));
    const seen = formData.get(`was_${variantId}`);
    // Negative values can't be typed but could exist in old data, so any whole number may be "seen".
    if (seen === null || !Number.isInteger(Number(seen))) redirect(withMessage(back, "error", "Reload the page and try again."));
    if (stock !== Number(seen)) updates.push({ variantId, was: Number(seen), stock });
  }
  if (!updates.length) redirect(withMessage(back, "ok", "No stock changes to save"));

  try {
    await prisma.$transaction(async (tx) => {
      for (const u of updates.sort((a, b) => a.variantId.localeCompare(b.variantId))) {
        const changed = await tx.productVariant.updateMany({
          where: { id: u.variantId, productId: id, stock: u.was },
          data: { stock: u.stock },
        });
        if (changed.count !== 1) throw new StaleStockError();
      }
      await audit(admin, { action: "stock", entity: "Product", entityId: id, summary: `Updated stock for ${updates.length} variants` }, tx);
    }, TRANSACTION);
  } catch (e) {
    if (!(e instanceof StaleStockError)) throw e;
    redirect(withMessage(back, "error", "Stock changed while you were editing (for example by a new order). Nothing was saved. Check the new numbers and enter your change again."));
  }

  updateTag(CATALOG_TAG);
  revalidatePath("/admin/inventory");
  redirect(withMessage(back, "ok", "Stock updated"));
}

/** Removes one color/size combination. Past orders keep their own copy of the line item. */
export async function deleteVariant(productId: string, variantId: string) {
  const admin = await requireAdmin("catalog:write");
  const back = `/admin/products/${productId}`;

  const variants = await prisma.productVariant.findMany({ where: { productId }, select: { id: true, colorName: true, size: true } });
  const target = variants.find((v) => v.id === variantId);
  if (!target) redirect(withMessage(back, "error", "That size no longer exists"));
  if (variants.length === 1) {
    redirect(withMessage(back, "error", "A product needs at least one size. Archive the product instead."));
  }

  await prisma.$transaction(async (tx) => {
    await tx.productVariant.delete({ where: { id: variantId } });
    await audit(admin, { action: "delete", entity: "Product", entityId: productId, summary: `Removed size ${target.size}` }, tx);
  });

  updateTag(CATALOG_TAG);
  revalidatePath("/admin/inventory");
  redirect(withMessage(back, "ok", `Removed size ${target.size}`));
}

// ───────────────────────── Archive / restore / duplicate / delete ─────────────────────────

const LIST = "/admin/products";

function done(back: string, msg: string): never {
  updateTag(CATALOG_TAG);
  revalidatePath(LIST);
  redirect(withMessage(back, "ok", msg));
}

/** Only ever send people back to the products area (the value comes from a form field). */
function safeBack(raw: FormDataEntryValue | null) {
  if (typeof raw !== "string" || !raw.startsWith("/admin/products") || raw.startsWith("//")) return LIST;
  try {
    const u = new URL(raw, "http://local");
    u.searchParams.delete("ok");
    u.searchParams.delete("error");
    return u.pathname + u.search;
  } catch {
    return LIST;
  }
}

const IdList = z.array(z.string().uuid()).min(1, "Select at least one product").max(200);

function selectedIds(formData: FormData, back: string) {
  const r = IdList.safeParse(formData.getAll("ids"));
  if (!r.success) redirect(withMessage(back, "error", r.error.issues[0].message));
  return r.data;
}

export async function archiveProduct(id: string) {
  const admin = await requireAdmin("catalog:write");
  const product = await prisma.$transaction(async (tx) => {
    const p = await tx.product.update({ where: { id }, data: { status: "ARCHIVED", deletedAt: new Date() } });
    await audit(admin, { action: "archive", entity: "Product", entityId: id, summary: `Archived product "${p.name}"` }, tx);
    return p;
  });
  done(LIST, `"${product.name}" archived — it is hidden from the store and can be restored any time`);
}

export async function restoreProduct(id: string) {
  const admin = await requireAdmin("catalog:write");
  const product = await prisma.$transaction(async (tx) => {
    const p = await tx.product.update({ where: { id }, data: { status: "DRAFT", deletedAt: null } });
    await audit(admin, { action: "restore", entity: "Product", entityId: id, summary: `Restored product "${p.name}" as a draft` }, tx);
    return p;
  });
  done(`${LIST}/${id}`, `"${product.name}" restored as a draft — review it, then publish`);
}

export async function duplicateProduct(id: string) {
  const admin = await requireAdmin("catalog:write");
  const src = await prisma.product.findUniqueOrThrow({
    where: { id },
    include: { images: { orderBy: { sortOrder: "asc" } }, variants: { orderBy: { position: "asc" } } },
  });

  let slug = `${src.slug}-copy`;
  for (let n = 2; await prisma.product.findUnique({ where: { slug }, select: { id: true } }); n++) slug = `${src.slug}-copy-${n}`;

  const position = await frontPosition();
  const copy = await prisma.$transaction(async (tx) => {
  const created = await tx.product.create({
    data: {
      name: `${src.name} (copy)`,
      slug,
      description: src.description,
      material: src.material,
      careInstructions: src.careInstructions,
      metaTitle: src.metaTitle,
      metaDescription: src.metaDescription,
      price: src.price,
      priceLarge: src.priceLarge,
      priceMid: src.priceMid,
      pairDiscount: src.pairDiscount,
      priceKids7: src.priceKids7,
      priceKids10: src.priceKids10,
      compareAtPrice: src.compareAtPrice,
      costPrice: src.costPrice,
      currency: src.currency,
      categoryId: src.categoryId,
      status: "DRAFT",
      featured: false,
      position,
      images: { create: src.images.map((i) => ({ url: i.url, alt: i.alt, sortOrder: i.sortOrder })) },
      variants: {
        create: src.variants.map((v) => ({
          sku: `${slug}-${v.colorName}-${v.size}`.toUpperCase().replace(/[^A-Z0-9]+/g, "-"),
          colorName: v.colorName,
          colorHex: v.colorHex,
          size: v.size,
          position: v.position,
          stock: 0,
        })),
      },
    },
  });
  await audit(admin, { action: "create", entity: "Product", entityId: created.id, summary: `Duplicated "${src.name}" → "${created.name}"` }, tx);
  return created;
  }, TRANSACTION);
  done(`${LIST}/${copy.id}`, "Duplicated as a draft with stock 0 — edit the name, images and stock, then publish");
}

type BulkAction = "publish" | "draft" | "archive" | "restore";

/** Publish / unpublish / archive / restore every selected product. */
export async function bulkProducts(action: BulkAction, formData: FormData) {
  const admin = await requireAdmin("catalog:write");
  const back = safeBack(formData.get("back"));
  const ids = selectedIds(formData, back);

  let skipped = 0;
  let targets = ids;
  if (action === "publish") {
    // A product with no photo or no variants must not go live.
    const ready = await prisma.product.findMany({
      where: { id: { in: ids }, images: { some: {} }, variants: { some: {} } },
      select: { id: true },
    });
    targets = ready.map((p) => p.id);
    skipped = ids.length - targets.length;
  }

  const data =
    action === "publish" ? { status: "ACTIVE" as const, deletedAt: null, publishedAt: new Date() }
    : action === "draft" ? { status: "DRAFT" as const, deletedAt: null }
    : action === "archive" ? { status: "ARCHIVED" as const, deletedAt: new Date() }
    : { status: "DRAFT" as const, deletedAt: null };

  const r = await prisma.$transaction(async (tx) => {
    const updated = await tx.product.updateMany({ where: { id: { in: targets } }, data });
    await audit(admin, { action, entity: "Product", summary: `Bulk ${action}: ${updated.count} product${updated.count === 1 ? "" : "s"}` }, tx);
    return updated;
  });

  const verb = { publish: "published", draft: "moved to drafts", archive: "archived", restore: "restored as drafts" }[action];
  done(back, `${r.count} product${r.count === 1 ? "" : "s"} ${verb}${skipped ? ` · ${skipped} skipped (need at least one image and one variant)` : ""}`);
}

const PUBLIC_PREFIX = "/storage/v1/object/public/products/";

/**
 * Removes uploaded image files from storage unless another product still points at the same file.
 * Runs after the products are already deleted, so it never fails the action: a leftover file is harmless.
 */
async function removeUnusedImages(urls: string[]) {
  try {
    const paths = new Set<string>();
    for (const url of urls) {
      const i = url.indexOf(PUBLIC_PREFIX);
      if (i === -1) continue;
      const stillUsed = await prisma.productImage.count({ where: { url } });
      if (stillUsed === 0) paths.add(decodeURIComponent(url.slice(i + PUBLIC_PREFIX.length).split("?")[0]));
    }
    if (!paths.size) return;
    const { error } = await createAdminClient().storage.from("products").remove([...paths]);
    if (error) logFailure("product image cleanup", error);
  } catch (e) {
    logFailure("product image cleanup", e);
  }
}

/** Deletes the products and writes the audit entry in one transaction. */
async function deleteProducts(
  ids: string[],
  entry: (deleted: { name: string }[]) => Parameters<typeof audit>[1],
  admin: Parameters<typeof audit>[0]
) {
  const rows = await prisma.product.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, status: true, images: { select: { url: true } } },
  });

  const urls = rows.flatMap((p) => p.images.map((i) => i.url));
  // Past orders keep their own copy of name/price/image; only the live link is cleared.
  await prisma.$transaction(async (tx) => {
    await tx.product.deleteMany({ where: { id: { in: rows.map((p) => p.id) } } });
    await audit(admin, entry(rows), tx);
  });
  updateTag(CATALOG_TAG);
  await removeUnusedImages(urls);
  return { deleted: rows };
}

export async function deleteProductPermanently(id: string, formData: FormData) {
  const admin = await requireAdmin("catalog:delete");
  const back = `${LIST}/${id}`;
  if (!formData.getAll("confirm").includes("DELETE")) redirect(withMessage(back, "error", "Type DELETE to confirm"));

  const { deleted } = await deleteProducts(
    [id],
    (rows) => ({ action: "delete", entity: "Product", entityId: id, summary: `Permanently deleted product "${rows[0]?.name}"` }),
    admin
  );
  done(LIST, `"${deleted[0]?.name}" permanently deleted`);
}

export async function bulkDeleteProducts(formData: FormData) {
  const admin = await requireAdmin("catalog:delete");
  const back = safeBack(formData.get("back"));
  if (!formData.getAll("confirm").includes("DELETE")) redirect(withMessage(back, "error", "Type DELETE to confirm"));
  const ids = selectedIds(formData, back);

  const { deleted } = await deleteProducts(
    ids,
    (rows) => ({ action: "delete", entity: "Product", summary: `Permanently deleted ${rows.length} product(s): ${rows.map((p) => p.name).join(", ")}`.slice(0, 480) }),
    admin
  );
  done(back, `${deleted.length} product${deleted.length === 1 ? "" : "s"} permanently deleted`);
}

/** Moves a product one step earlier/later in the store, or to the very front. */
export async function moveProduct(id: string, where: "up" | "down" | "top", formData: FormData) {
  await requireAdmin("catalog:write");
  const back = safeBack(formData.get("back"));

  const list = await prisma.product.findMany({
    where: { deletedAt: null },
    orderBy: [{ position: "asc" }, { createdAt: "desc" }],
    select: { id: true },
  });
  const ids = list.map((p) => p.id);
  const i = ids.indexOf(id);
  if (i === -1) redirect(back);

  if (where === "top") ids.unshift(...ids.splice(i, 1));
  else {
    const j = where === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= ids.length) redirect(back);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }

  // Re-number everything so positions stay unique and gap-free.
  await prisma.$transaction(ids.map((pid, n) => prisma.product.update({ where: { id: pid }, data: { position: n } })));

  updateTag(CATALOG_TAG);
  revalidatePath(LIST);
  redirect(back);
}
