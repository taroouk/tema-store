/** H5: saving old stock numbers must not overwrite newer reservations. In-memory database model only. */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeOrderDb } from "./helpers/fake-order-db";

type FakeDb = ReturnType<typeof import("./helpers/fake-order-db").createFakeOrderDb>;
const env = vi.hoisted(() => ({ db: null as unknown as FakeDb, tags: [] as string[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ updateTag: (t: string) => env.tags.push(t), revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("redirect"), { url });
  },
}));
vi.mock("@/lib/auth/session", () => ({ requireAdmin: async () => ({ id: "admin-1", email: "admin@test" }) }));
vi.mock("@/lib/catalog", () => ({ CATALOG_TAG: "catalog" }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/prisma/client", () => ({
  prisma: new Proxy({}, { get: (_t, key) => (key === "then" ? undefined : env.db.prisma[key as keyof FakeDb["prisma"]]) }),
}));

import { setVariantStock } from "@/app/admin/(panel)/inventory/actions";
import { updateStock } from "@/app/admin/(panel)/products/actions";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const stock = (id: string) => env.db.committed.get(`variant:${id}`)!.stock;
/** A customer order reserving stock, as checkout does. */
const reserve = (id: string, quantity: number) =>
  env.db.prisma.$transaction((tx) => tx.productVariant.updateMany({ where: { id, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } }));

/** The product page's stock form, as loaded now. */
function loadForm(changes: Record<string, number> = {}) {
  const f = new FormData();
  for (const id of [A, B]) {
    f.set(`was_${id}`, String(stock(id)));
    f.set(`stock_${id}`, String(changes[id] ?? stock(id)));
  }
  return f;
}
async function flash(form: FormData) {
  try {
    await updateStock("p1", form);
  } catch (e) {
    const url = (e as { url?: string }).url;
    if (!url) return `threw: ${(e as Error).message}`;
    const q = new URL(url, "http://x").searchParams;
    return q.has("ok") ? `ok: ${q.get("ok")}` : `error: ${q.get("error")}`;
  }
  return "no redirect";
}

beforeEach(() => {
  env.db = createFakeOrderDb();
  env.tags.length = 0;
  env.db.committed.set(`variant:${A}`, { productId: "p1", stock: 10 });
  env.db.committed.set(`variant:${B}`, { productId: "p1", stock: 10 });
});

describe("product page stock form", () => {
  it("saves only the changed size, with its audit entry", async () => {
    expect(await flash(loadForm({ [A]: 25 }))).toBe("ok: Stock updated");
    expect([stock(A), stock(B), env.db.audits.length]).toEqual([25, 10, 1]);
  });

  it("an untouched size keeps a reservation made after the page loaded", async () => {
    const form = loadForm({ [A]: 25 });
    await reserve(B, 3);
    expect(await flash(form)).toBe("ok: Stock updated");
    expect([stock(A), stock(B)]).toEqual([25, 7]);
  });

  it("a changed size that was reserved meanwhile refuses the whole save", async () => {
    const form = loadForm({ [A]: 25, [B]: 30 });
    await reserve(B, 3);
    expect(await flash(form)).toMatch(/^error: Stock changed while you were editing/);
    expect([stock(A), stock(B), env.db.audits.length, env.tags.length]).toEqual([10, 7, 0, 0]);
  });

  it("a reservation holding the row while the form saves is not overwritten (on the database model)", async () => {
    const form = loadForm({ [A]: 25 });
    const { control } = env.db;
    let open!: () => void;
    let atCommit!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const reached = new Promise<void>((r) => (atCommit = r));
    control.beforeCommit = async () => {
      control.beforeCommit = null;
      atCommit();
      await gate;
    };
    const order = reserve(A, 4);
    await reached;
    control.onBlocked = () => open();
    const [, message] = await Promise.all([order, flash(form)]);
    expect(control.blocked).toBeGreaterThan(0);
    expect(message).toMatch(/^error: Stock changed/);
    expect(stock(A)).toBe(6);
  });

  it("an audit failure rolls the stock back", async () => {
    env.db.control.fail.set("auditLog.create", 0);
    expect(await flash(loadForm({ [A]: 25 }))).toBe("threw: injected failure: auditLog.create");
    expect([stock(A), env.tags.length]).toEqual([10, 0]);
  });

  it("refuses missing 'seen' values and bad numbers, and does nothing when nothing changed", async () => {
    const noSeen = loadForm({ [A]: 25 });
    noSeen.delete(`was_${A}`);
    expect(await flash(noSeen)).toBe("error: Reload the page and try again.");
    const blank = loadForm();
    blank.set(`stock_${A}`, "");
    expect(await flash(blank)).toMatch(/whole number/);
    expect(await flash(loadForm())).toBe("ok: No stock changes to save");
    expect([stock(A), env.db.audits.length]).toEqual([10, 0]);
  });
});

describe("inventory board (setVariantStock)", () => {
  it("saves when the number is still the one the admin saw", async () => {
    expect(await setVariantStock(A, 12, 10)).toEqual({ ok: true });
    expect([stock(A), env.db.audits.map((a) => a.summary)]).toEqual([12, ['Stock "Hoodie" / M: 10 → 12']]);
  });

  it("returns the current number and writes nothing after a newer reservation", async () => {
    await reserve(A, 3);
    expect(await setVariantStock(A, 12, 10)).toEqual({ ok: false, current: 7 });
    expect([stock(A), env.db.audits.length, env.tags.length]).toEqual([7, 0, 0]);
  });

  it("a repeated request is harmless", async () => {
    await setVariantStock(A, 12, 10);
    expect(await setVariantStock(A, 12, 10)).toEqual({ ok: true });
    expect(env.db.audits).toHaveLength(1);
  });

  it("an audit failure rolls back", async () => {
    env.db.control.fail.set("auditLog.create", 0);
    await expect(setVariantStock(A, 12, 10)).rejects.toThrow("injected failure");
    expect([stock(A), env.tags.length]).toEqual([10, 0]);
  });
});
