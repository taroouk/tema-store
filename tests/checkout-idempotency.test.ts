/**
 * H4: retrying a checkout whose reply was lost must not create a second order. Isolated: in-memory
 * database model (including a primary-key conflict). Overlap results are NOT proof of PostgreSQL behaviour.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeOrderDb } from "./helpers/fake-order-db";

type FakeDb = ReturnType<typeof import("./helpers/fake-order-db").createFakeOrderDb>;
const env = vi.hoisted(() => ({
  db: null as unknown as FakeDb,
  mails: 0,
  failSettings: false,
  failAfterCommit: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  unstable_cache: (fn: unknown) => fn,
  updateTag: () => {
    if (env.failAfterCommit) throw new Error("cache unavailable");
  },
  revalidatePath: () => {},
}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/notify", () => ({ notifyNewOrder: async () => void env.mails++ }));
vi.mock("@/lib/realtime", () => ({ publishAdminEvent: async () => {} }));
vi.mock("@/lib/catalog", () => ({ CATALOG_TAG: "catalog" }));
vi.mock("@/lib/settings", async () => {
  const pricing = await import("@/lib/pricing");
  return {
    getSettings: async () => {
      if (env.failSettings) throw new Error("settings unavailable");
      return { ...pricing.DEFAULT_PRICING, bundle: { enabled: false }, payments: pricing.DEFAULT_PAYMENTS, supportEmail: "" };
    },
  };
});
vi.mock("@/lib/prisma/client", () => ({
  prisma: new Proxy({}, { get: (_t, key) => (key === "then" ? undefined : env.db.prisma[key as keyof FakeDb["prisma"]] ?? tx(key)) }),
}));
// checkCoupon is only reached inside the transaction here.
const tx = (key: unknown) => {
  throw new Error(`unexpected global call: ${String(key)}`);
};

import { placeOrder } from "@/app/checkout/actions";
import { checkoutAttemptKey, clearCheckoutAttempt } from "@/lib/checkout-attempt";
import { orderIdForAttempt } from "@/lib/orders/attempt";

process.env.ORDER_TOKEN_SECRET = "test-secret";
const PRODUCT = "00000000-0000-4000-8000-000000000001";
const KEY = "11111111-1111-4111-8111-111111111111";

function seed({ stockM = 5, stockL = 5 } = {}) {
  env.db.committed.set(`product:${PRODUCT}`, {
    id: PRODUCT, name: "Hoodie", price: 500, images: [],
    variants: [
      { id: "vB", colorName: "Black", size: "M", sku: "H-M" },
      { id: "vA", colorName: "Black", size: "L", sku: "H-L" },
    ],
  });
  env.db.committed.set("variant:vB", { stock: stockM });
  env.db.committed.set("variant:vA", { stock: stockL });
  env.db.committed.set("coupon:SAVE", { id: "c1", code: "SAVE", isActive: true, type: "PERCENT", value: 10, usedCount: 0, maxUses: 1 });
}

const input = (over: Record<string, unknown> = {}) => ({
  email: "", phone: "01012345678", firstName: "Qa", lastName: "Tester", governorate: "Cairo", city: "Nasr City",
  address: "1 Test Street", shippingMethod: "standard", paymentMethod: "cod", attemptKey: KEY,
  items: [{ productId: PRODUCT, colorId: "black", size: "M", quantity: 2 }],
  ...over,
});
const orders = () => [...env.db.committed.keys()].filter((k) => k.startsWith("order:"));
const stockM = () => env.db.committed.get("variant:vB")!.stock;
const log = vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  env.db = createFakeOrderDb();
  env.mails = 0;
  env.failSettings = env.failAfterCommit = false;
  log.mockClear();
  seed();
});

describe("same attempt, submitted again", () => {
  it("returns the saved order: one order, stock taken once, one notification", async () => {
    const first = await placeOrder(input());
    const second = await placeOrder(input());
    expect(first.ok).toBe(true);
    expect(second).toEqual(first);
    expect([orders().length, stockM(), env.mails]).toEqual([1, 3, 1]);
    expect(orders()[0]).toBe(`order:${orderIdForAttempt(KEY)}`);
  });

  it("works after the stock has since run out, and when settings can't be read", async () => {
    const first = await placeOrder(input());
    expect(first.ok).toBe(true);
    env.db.committed.set("variant:vB", { stock: 0 });
    env.failSettings = true;
    expect(await placeOrder(input())).toEqual(first);
    expect(orders()).toHaveLength(1);
  });

  it("does not use a limited coupon twice", async () => {
    const first = await placeOrder(input({ coupon: "SAVE" }));
    expect(first.ok).toBe(true);
    expect(await placeOrder(input({ coupon: "SAVE" }))).toEqual(first);
    expect(env.db.committed.get("coupon:SAVE")!.usedCount).toBe(1);
  });

  it("the commit succeeds but its reply is lost: reported as success", async () => {
    const real = env.db.prisma.$transaction;
    env.db.prisma.$transaction = async (fn, o) => {
      await real(fn, o);
      throw new Error("connection closed after COMMIT");
    };
    expect((await placeOrder(input())).ok).toBe(true);
    expect([orders().length, stockM()]).toEqual([1, 3]);
  });

  it("an error after the commit does not turn a saved order into a failure", async () => {
    env.failAfterCommit = true;
    expect((await placeOrder(input())).ok).toBe(true);
    expect(orders()).toHaveLength(1);
  });

  it("two simultaneous submits (on the database model): one order, the other gets the same answer", async () => {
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
    const a = placeOrder(input());
    await reached;
    control.onBlocked = () => open();
    const b = placeOrder(input());
    const [x, y] = await Promise.all([a, b]);
    expect(control.blocked).toBeGreaterThan(0);
    expect(x.ok).toBe(true);
    expect(y).toEqual(x);
    expect([orders().length, stockM(), env.mails]).toEqual([1, 3, 1]);
  });

  it("simultaneous submits for the last stock: the loser still gets the winner's order", async () => {
    env.db.committed.set("variant:vB", { stock: 2 });
    const [x, y] = await Promise.all([placeOrder(input()), placeOrder(input())]);
    expect(x.ok && y.ok).toBe(true);
    expect([orders().length, stockM()]).toEqual([1, 0]);
  });
});

describe("same key, different situation", () => {
  const second = async (over: Record<string, unknown>) => {
    await placeOrder(input());
    return placeOrder(input(over));
  };

  for (const [label, over] of [
    ["quantity", { items: [{ productId: PRODUCT, colorId: "black", size: "M", quantity: 1 }] }],
    ["address", { address: "2 Other Street" }],
    ["payment method", { paymentMethod: "wallet", paymentSender: "01000000000", paymentReference: "REF123" }],
  ] as const) {
    it(`changed ${label}: says the earlier order exists, creates nothing, asks for a new attempt`, async () => {
      const r = await second(over);
      expect(r).toMatchObject({ ok: false, newAttempt: true });
      expect(r.ok === false && r.error).toMatch(/already received as order #1001/);
      expect([orders().length, stockM()]).toEqual([1, 3]);
    });
  }

  it("a different phone learns nothing about the order", async () => {
    const r = await second({ phone: "01112345678" });
    expect(r).toEqual({ ok: false, newAttempt: true, error: "Something went wrong placing your order. Please try again." });
    expect(orders()).toHaveLength(1);
  });

  it("a cancelled order is not presented as a success", async () => {
    await placeOrder(input());
    env.db.committed.get(orders()[0])!.status = "CANCELLED";
    const r = await placeOrder(input());
    expect(r.ok === false && r.error).toMatch(/since cancelled/);
  });

  it("a new key makes a new order, and a request without a key behaves as before", async () => {
    await placeOrder(input({ items: [{ productId: PRODUCT, colorId: "black", size: "M", quantity: 1 }] }));
    await placeOrder(input({ attemptKey: "22222222-2222-4222-8222-222222222222", items: [{ productId: PRODUCT, colorId: "black", size: "M", quantity: 1 }] }));
    await placeOrder(input({ attemptKey: undefined, items: [{ productId: PRODUCT, colorId: "black", size: "M", quantity: 1 }] }));
    expect([orders().length, stockM()]).toEqual([3, 2]);
  });

  it("the key can't be used to pick an order id", () => {
    expect(orderIdForAttempt(KEY)).not.toBe(KEY);
    expect(orderIdForAttempt(KEY)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("failures", () => {
  it("database down before anything: says it can't be confirmed and logs no message text", async () => {
    env.db.control.fail.set("order.findUnique", 0);
    const r = await placeOrder(input());
    expect(r.ok === false && r.error).toMatch(/couldn't confirm/);
    expect(orders()).toHaveLength(0);
  });

  it("a failed transaction leaves nothing, and the retry creates exactly one order", async () => {
    env.db.control.fail.set("order.create", 0);
    expect(await placeOrder(input())).toEqual({ ok: false, error: "Something went wrong placing your order. Please try again." });
    expect([orders().length, stockM()]).toEqual([0, 5]);
    expect(log.mock.calls.flat().join(" ")).not.toContain("injected failure");
    env.db.control.fail.clear();
    expect((await placeOrder(input())).ok).toBe(true);
    expect([orders().length, stockM()]).toEqual([1, 3]);
  });

  it("locks stock rows in one fixed order whatever the cart order", async () => {
    await placeOrder(input({ items: ["M", "L"].map((size) => ({ productId: PRODUCT, colorId: "black", size, quantity: 1 })) }));
    expect(env.db.control.log.filter((l) => l.startsWith("stock-lock:"))).toEqual(["stock-lock:vA", "stock-lock:vB"]);
  });
});

describe("the browser's attempt key", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
    clearCheckoutAttempt();
  });

  it("stays the same until cleared, and expires after a day", () => {
    const first = checkoutAttemptKey(1000);
    expect(checkoutAttemptKey(2000)).toBe(first);
    expect(checkoutAttemptKey(1000 + 25 * 3_600_000)).not.toBe(first);
    const current = checkoutAttemptKey(1000 + 25 * 3_600_000);
    clearCheckoutAttempt();
    expect(checkoutAttemptKey(1000 + 25 * 3_600_000)).not.toBe(current);
  });

  it("is read back after a reload, and still works when storage is blocked", () => {
    store.set("tema_checkout_attempt", JSON.stringify({ key: KEY, at: 1000 }));
    expect(checkoutAttemptKey(2000)).toBe(KEY);
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => {} });
    const k = checkoutAttemptKey(3000);
    expect(checkoutAttemptKey(4000)).toBe(k);
  });
});
