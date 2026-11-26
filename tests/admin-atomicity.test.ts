/**
 * M3: every admin change and its audit entry commit together or not at all, and the store cache is
 * refreshed only after a commit. Isolated: a recording fake that keeps a transaction's writes only
 * if the transaction succeeds. It checks how the code uses transactions, not real database behaviour.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Write = { call: string; inTransaction: boolean };
const env = vi.hoisted(() => ({
  committed: [] as { call: string; inTransaction: boolean }[],
  tags: [] as string[],
  failAudit: false,
  failCleanup: false,
  removed: [] as string[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f, updateTag: (t: string) => env.tags.push(t), revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("redirect"), { url });
  },
}));
vi.mock("@/lib/auth/session", () => ({ requireAdmin: async () => ({ id: "admin-1", email: "admin@test" }) }));
vi.mock("@/lib/catalog", () => ({ CATALOG_TAG: "catalog" }));
vi.mock("@/lib/content", () => ({ CONTENT_TAG: "content", PAGE_SLUGS: ["privacy"] }));
vi.mock("@/lib/settings", () => ({ SETTINGS_TAG: "settings" }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: () => ({
        remove: async (paths: string[]) => {
          if (env.failCleanup) throw new Error("storage down");
          env.removed.push(paths);
          return { error: null };
        },
      }),
    },
  }),
}));

vi.mock("@/lib/prisma/client", () => {
  const ID = "00000000-0000-4000-8000-000000000001";
  const row = {
    id: ID, name: "Name", code: "CODE", email: "e@test", phone: null, question: "Why?", slug: "slug", title: "T", size: "M", stock: 5,
    productId: ID, product: { name: "Hoodie" }, _count: { products: 0 }, description: "d", categoryId: ID, featured: false,
    images: [{ url: "https://x.supabase.co/storage/v1/object/public/products/2026/a.png", alt: "", sortOrder: 0 }],
    variants: [
      { id: "v1", colorName: "Default", colorHex: "#000000", size: "M", position: 0 },
      { id: "v2", colorName: "Default", colorHex: "#000000", size: "L", position: 1 },
    ],
  };
  const READS = ["findUnique", "findUniqueOrThrow", "findMany", "findFirst", "count", "aggregate"];
  const model = (name: string, sink: { call: string; inTransaction: boolean }[], inTransaction: boolean) =>
    new Proxy({}, {
      get: (_t, op: string) => async (args?: { where?: { slug?: string; id?: string } }) => {
        const call = `${name}.${op}`;
        if (READS.includes(op)) {
          if (op === "findMany") return name === "productVariant" ? row.variants : [row];
          if (op === "count") return 0;
          if (op === "aggregate") return { _min: { position: 0 }, _max: { position: 0 } };
          // duplicateProduct looks for a free slug
          if (name === "product" && op === "findUnique" && args?.where?.slug) return null;
          return row;
        }
        if (name === "auditLog" && env.failAudit) throw new Error("injected audit failure");
        sink.push({ call, inTransaction });
        return op.endsWith("Many") ? { count: 1 } : row;
      },
    });
  const client = (sink: Write[], inTransaction: boolean) =>
    new Proxy({}, { get: (_t, key: string) => (key === "then" ? undefined : model(key, sink, inTransaction)) });
  return {
    prisma: new Proxy({}, {
      get: (_t, key: string) => {
        if (key === "then") return undefined;
        if (key === "$transaction") {
          return async (work: unknown) => {
            if (typeof work !== "function") return Promise.all(work as Promise<unknown>[]);
            const pending: Write[] = [];
            const result = await (work as (tx: unknown) => Promise<unknown>)(client(pending, true));
            env.committed.push(...pending);
            return result;
          };
        }
        return model(key, env.committed, false);
      },
    }),
  };
});

import { deleteCustomer, saveCustomerNotes } from "@/app/admin/(panel)/customers/[id]/actions";
import { createCategory, deleteCategory, updateCategory } from "@/app/admin/(panel)/categories/actions";
import { createCoupon, deleteCoupon, updateCoupon } from "@/app/admin/(panel)/coupons/actions";
import { openAllSizes, setSizesClosed } from "@/app/admin/(panel)/daily-sizes/actions";
import { createFaq, deleteFaq, updateFaq } from "@/app/admin/(panel)/faq/actions";
import { deleteMessage, setMessageStatus } from "@/app/admin/(panel)/messages/actions";
import { resetPage, savePage } from "@/app/admin/(panel)/pages/actions";
import {
  archiveProduct, bulkDeleteProducts, bulkProducts, createProduct, deleteProductPermanently, deleteVariant,
  duplicateProduct, restoreProduct, updateProduct,
} from "@/app/admin/(panel)/products/actions";
import { saveSettings } from "@/app/admin/(panel)/settings/actions";
import { deleteSubscriber } from "@/app/admin/(panel)/subscribers/actions";

const ID = "00000000-0000-4000-8000-000000000001";
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};
const product = () => form({ name: "Hoodie", categoryId: ID, description: "d", price: "500", status: "DRAFT", sizes: "M, L, XL", images: "/a.png" });
const settings = () =>
  form({
    storeName: "Tema", supportEmail: "", supportPhone: "", announcement: "", storeHours: "", unpaidHoldHours: "48", commercialRegister: "",
    taxCardNumber: "", businessAddress: "", instagramUrl: "", facebookUrl: "", tiktokUrl: "", xUrl: "", pinterestUrl: "", whatsappNumber: "",
    googleVerification: "", bingVerification: "", standardShippingFee: "80", freeShippingThreshold: "1500", bundle2Percent: "5",
    bundle3Percent: "10", bundleTextEn: "", bundleTextAr: "", codEnabled: "on", instapayHandle: "", instapayAccountName: "",
    walletProvider: "", walletNumber: "", paymentInstructions: "",
  });
const coupon = () => form({ code: "SAVE10", type: "PERCENT", value: "10" });
const category = () => form({ name: "Hats", image: "" });
const faq = () => form({ question: "Why this?", answer: "Because.", position: "1" });
const page = () => form({ title: "About", description: "", body: "A long enough body text." });
const bulk = () => {
  const f = form({ confirm: "DELETE" });
  f.append("ids", ID);
  return f;
};

const ACTIONS: [string, () => Promise<unknown>][] = [
  ["createProduct", () => createProduct(product())],
  ["updateProduct", () => updateProduct(ID, product())],
  ["deleteVariant", () => deleteVariant(ID, "v1")],
  ["archiveProduct", () => archiveProduct(ID)],
  ["restoreProduct", () => restoreProduct(ID)],
  ["duplicateProduct", () => duplicateProduct(ID)],
  ["bulkProducts", () => bulkProducts("draft", bulk())],
  ["deleteProductPermanently", () => deleteProductPermanently(ID, bulk())],
  ["bulkDeleteProducts", () => bulkDeleteProducts(bulk())],
  ["createCategory", () => createCategory(category())],
  ["updateCategory", () => updateCategory(ID, category())],
  ["deleteCategory", () => deleteCategory(ID)],
  ["createCoupon", () => createCoupon(coupon())],
  ["updateCoupon", () => updateCoupon(ID, coupon())],
  ["deleteCoupon", () => deleteCoupon(ID)],
  ["saveSettings", () => saveSettings(settings())],
  ["setSizesClosed", () => setSizesClosed(ID, ["M"], true)],
  ["openAllSizes", () => openAllSizes()],
  ["createFaq", () => createFaq(faq())],
  ["updateFaq", () => updateFaq(ID, faq())],
  ["deleteFaq", () => deleteFaq(ID)],
  ["savePage", () => savePage("privacy", page())],
  ["resetPage", () => resetPage("privacy")],
  ["setMessageStatus", () => setMessageStatus(ID, "READ")],
  ["deleteMessage", () => deleteMessage(ID)],
  ["deleteSubscriber", () => deleteSubscriber(ID)],
  ["saveCustomerNotes", () => saveCustomerNotes(ID, form({ notes: "n" }))],
  ["deleteCustomer", () => deleteCustomer(ID)],
];

/** Resolves on a success redirect or return; throws on any other failure, including error redirects. */
async function run(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (e) {
    const url = (e as { url?: string }).url;
    if (!url || url.includes("error=")) throw url ? new Error(decodeURIComponent(url)) : e;
  }
}

vi.spyOn(console, "error").mockImplementation(() => {});
beforeEach(() => {
  env.committed.length = env.tags.length = env.removed.length = 0;
  env.failAudit = env.failCleanup = false;
});

describe.each(ACTIONS)("%s", (_name, action) => {
  it("commits its change and audit entry in one transaction", async () => {
    await run(action);
    expect(env.committed.map((w) => w.call)).toContain("auditLog.create");
    expect(env.committed.length).toBeGreaterThanOrEqual(2);
    expect(env.committed.filter((w) => !w.inTransaction)).toEqual([]);
  });

  it("saves nothing and refreshes nothing when the audit entry fails", async () => {
    env.failAudit = true;
    await expect(run(action)).rejects.toThrow("injected audit failure");
    expect(env.committed).toEqual([]);
    expect(env.tags).toEqual([]);
  });
});

describe("product deletion cleanup (M4)", () => {
  it("removes unused image files after the commit", async () => {
    await run(() => deleteProductPermanently(ID, bulk()));
    expect(env.removed).toEqual([["2026/a.png"]]);
  });

  it("a storage failure doesn't report the committed deletion as failed, and the store still refreshes", async () => {
    env.failCleanup = true;
    await run(() => deleteProductPermanently(ID, bulk()));
    expect(env.committed.map((w) => w.call)).toEqual(["product.deleteMany", "auditLog.create"]);
    expect(env.tags).toContain("catalog");
  });
});
