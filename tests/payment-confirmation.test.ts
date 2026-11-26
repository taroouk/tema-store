/**
 * confirmPayment and the order's stock/coupon reservations. Isolated: the database is the in-memory
 * model in helpers/fake-order-db.ts. Results for overlapping requests depend on that model and are
 * NOT proof of real PostgreSQL behaviour.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeOrderDb } from "./helpers/fake-order-db";

type FakeDb = ReturnType<typeof import("./helpers/fake-order-db").createFakeOrderDb>;
const env = vi.hoisted(() => ({
  db: null as unknown as FakeDb,
  mails: [] as { event: string; order: Record<string, unknown> }[],
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ updateTag: () => {}, revalidatePath: (p: string) => env.revalidated.push(p) }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("redirect"), { url });
  },
}));
vi.mock("@/lib/auth/session", () => ({ requireAdmin: async () => ({ id: "admin-1", email: "admin@test" }) }));
vi.mock("@/lib/notify", () => ({
  notifyOrderStatus: async (order: Record<string, unknown>, event: string) => void env.mails.push({ event, order }),
}));
vi.mock("@/lib/catalog", () => ({ CATALOG_TAG: "catalog" }));
vi.mock("@/lib/prisma/client", () => ({
  prisma: new Proxy({}, { get: (_t, key) => (key === "then" ? undefined : env.db.prisma[key as keyof FakeDb["prisma"]]) }),
}));

import { confirmPayment, deleteOrder, updateOrder } from "@/app/admin/(panel)/orders/actions";

const ID = "o1";
// While the order holds its stock: variants A=8, B=4 and the coupon has 1 use. Released: A=10, B=5, 0 uses.
const HELD = { a: 8, b: 4, used: 1 };
const FREE = { a: 10, b: 5, used: 0 };

function seed(status = "PENDING", paymentStatus = "AWAITING_VERIFICATION") {
  const released = status === "CANCELLED" || status === "REFUNDED";
  env.db.committed.set(`order:${ID}`, {
    id: ID, number: 1001, status, paymentStatus, updatedAt: new Date(0), paidAt: null, paymentMethod: "INSTAPAY", paymentReference: "REF1",
    email: "c@test", customerName: "C", couponCode: "SAVE",
    items: [
      { variantId: "vA", quantity: 2, name: "Hoodie", size: "L" },
      { variantId: "vB", quantity: 1, name: "Pants", size: "M" },
    ],
  });
  env.db.committed.set("variant:vA", { stock: released ? 10 : 8 });
  env.db.committed.set("variant:vB", { stock: released ? 5 : 4 });
  env.db.committed.set("coupon:SAVE", { id: "c1", usedCount: released ? 0 : 1, maxUses: 5 });
}

const stock = () => ({
  a: env.db.committed.get("variant:vA")!.stock,
  b: env.db.committed.get("variant:vB")!.stock,
  used: env.db.committed.get("coupon:SAVE")!.usedCount,
});
const order = () => env.db.committed.get(`order:${ID}`) as Record<string, unknown> | undefined;
const state = () => (order() ? `${order()!.status}/${order()!.paymentStatus}` : "DELETED");
const snapshot = () => JSON.stringify([[...env.db.committed], env.db.audits]);
const summaries = () => env.db.audits.map((a) => a.summary);
const stockWrites = () => env.db.control.log.filter((op) => /^(productVariant|coupon)\./.test(op));

/** Runs an action and returns how it ended. */
async function outcome(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (e) {
    const url = (e as { url?: string }).url;
    if (!url) return `threw: ${(e as Error).message}`;
    const q = new URL(url, "http://x").searchParams;
    return q.has("ok") ? `ok: ${q.get("ok")}` : `error: ${q.get("error")}`;
  }
  return "no redirect";
}

const confirm = () => confirmPayment(ID);
function cancel(seen = "PENDING", to = "CANCELLED") {
  const f = new FormData();
  f.set("status", to);
  f.set("expectedStatus", seen);
  const loaded = env.db.committed.get(`order:${ID}`)?.updatedAt as Date | undefined;
  f.set("expectedUpdatedAt", (loaded ?? new Date(0)).toISOString());
  f.set("paymentStatus", "AWAITING_VERIFICATION");
  return updateOrder(ID, f);
}

/**
 * Holds the first request just before COMMIT until the second waits on its row lock (or finishes).
 * With `failFirst`, the first request's commit then fails.
 */
async function overlap(first: () => Promise<unknown>, second: () => Promise<unknown>, { failFirst = false } = {}) {
  const { control } = env.db;
  let open!: () => void;
  let atCommit!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  const reached = new Promise<void>((r) => (atCommit = r));
  control.beforeCommit = async () => {
    control.beforeCommit = null;
    atCommit();
    await gate;
    if (failFirst) throw new Error("first commit failed");
  };
  const a = outcome(first);
  await reached;
  control.onBlocked = () => open();
  const b = outcome(second);
  void b.finally(() => open());
  const results = await Promise.all([a, b]);
  expect(control.blocked, "the second request must really have overlapped").toBeGreaterThan(0);
  return results;
}

const REFUSED = /^error: Payment was not confirmed and nothing was changed/;

beforeEach(() => {
  env.db = createFakeOrderDb();
  env.mails.length = env.revalidated.length = 0;
});

describe("normal confirmation", () => {
  for (const paymentStatus of ["AWAITING_VERIFICATION", "UNPAID", "FAILED"]) {
    it(`pending order with payment ${paymentStatus} becomes CONFIRMED and PAID`, async () => {
      seed("PENDING", paymentStatus);
      expect(await outcome(confirm)).toBe("ok: Payment confirmed");
      expect(state()).toBe("CONFIRMED/PAID");
      expect(order()!.paidAt).toBeInstanceOf(Date);
      expect(stock()).toEqual(HELD);
      expect(stockWrites()).toEqual([]);
      expect(summaries()).toEqual(["Order #1001: payment confirmed (INSTAPAY, ref REF1)"]);
      expect(env.mails.map((m) => [m.event, m.order.number, m.order.email])).toEqual([["PAYMENT_CONFIRMED", 1001, "c@test"]]);
      expect(env.revalidated).toEqual(["/admin/orders"]);
    });
  }

  it("cancelling after confirmation returns stock and coupon exactly once", async () => {
    seed();
    await outcome(confirm);
    expect(await outcome(() => cancel("CONFIRMED"))).toBe("ok: Order updated");
    expect(await outcome(confirm)).toMatch(REFUSED);
    expect([state().split("/")[0], stock()]).toEqual(["CANCELLED", FREE]);
  });
});

describe("delayed or invalid confirmation is refused and changes nothing", () => {
  const refused = async (expected: object) => {
    const before = snapshot();
    expect(await outcome(confirm)).toMatch(REFUSED);
    expect(snapshot()).toBe(before);
    expect(stock()).toEqual(expected);
    expect(stockWrites()).toEqual([]);
    expect(env.mails).toEqual([]);
    expect(env.revalidated).toEqual([]);
  };

  for (const status of ["CANCELLED", "REFUNDED"]) {
    it(`${status} order`, async () => {
      seed(status);
      await refused(FREE);
    });
  }

  for (const status of ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"]) {
    it(`order already ${status}`, async () => {
      seed(status);
      await refused(HELD);
    });
  }

  for (const paymentStatus of ["PAID", "REFUNDED"]) {
    it(`pending order whose payment is already ${paymentStatus}`, async () => {
      seed("PENDING", paymentStatus);
      await refused(HELD);
    });
  }

  it("a deleted order", async () => {
    seed();
    env.db.committed.delete(`order:${ID}`);
    await refused(HELD);
  });

  it("a repeated confirmation: one payment, one audit entry, one email", async () => {
    seed();
    await outcome(confirm);
    const before = snapshot();
    expect(await outcome(confirm)).toMatch(REFUSED);
    expect(snapshot()).toBe(before);
    expect([env.db.audits.length, env.mails.length, stock()]).toEqual([1, 1, HELD]);
  });
});

describe("overlapping requests (on the database model only)", () => {
  it("cancellation first, confirmation waiting: the order stays cancelled", async () => {
    seed();
    const [a, b] = await overlap(() => cancel(), confirm);
    expect(a).toBe("ok: Order updated");
    expect(b).toMatch(REFUSED);
    expect([state(), stock(), env.db.audits.length]).toEqual(["CANCELLED/AWAITING_VERIFICATION", FREE, 1]);
    expect(env.mails.map((m) => m.event)).toEqual(["CANCELLED"]);
  });

  it("confirmation first, cancellation waiting: cancellation is refused, a fresh retry releases once", async () => {
    seed();
    const [a, b] = await overlap(confirm, () => cancel());
    expect(a).toBe("ok: Payment confirmed");
    expect(b).toMatch(/^error: This order was changed/);
    expect([state(), stock(), env.db.audits.length]).toEqual(["CONFIRMED/PAID", HELD, 1]);
    await outcome(() => cancel("CONFIRMED"));
    expect([state().split("/")[0], stock(), env.db.audits.length]).toEqual(["CANCELLED", FREE, 2]);
  });

  it("refund first, confirmation waiting: the order stays refunded", async () => {
    seed();
    const [, b] = await overlap(() => cancel("PENDING", "REFUNDED"), confirm);
    expect(b).toMatch(REFUSED);
    expect([state().split("/")[0], stock()]).toEqual(["REFUNDED", FREE]);
  });

  it("deletion first, confirmation waiting: nothing is revived", async () => {
    seed();
    const [, b] = await overlap(() => deleteOrder(ID), confirm);
    expect(b).toMatch(REFUSED);
    expect([state(), stock(), env.db.audits.length]).toEqual(["DELETED", FREE, 1]);
  });

  it("confirmation first, deletion waiting: deletion is refused", async () => {
    seed();
    const [a, b] = await overlap(confirm, () => deleteOrder(ID));
    expect(a).toBe("ok: Payment confirmed");
    expect(b).toMatch(/^error: This order was changed/);
    expect([state(), stock()]).toEqual(["CONFIRMED/PAID", HELD]);
  });

  it("two confirmations: exactly one succeeds", async () => {
    seed();
    const [a, b] = await overlap(confirm, confirm);
    expect(a).toBe("ok: Payment confirmed");
    expect(b).toMatch(REFUSED);
    expect([state(), stock(), env.db.audits.length, env.mails.length]).toEqual(["CONFIRMED/PAID", HELD, 1, 1]);
  });

  it("cancellation that fails while confirmation waits: the order is confirmed with stock held", async () => {
    seed();
    const [a, b] = await overlap(() => cancel(), confirm, { failFirst: true });
    expect(a).toBe("threw: first commit failed");
    expect(b).toBe("ok: Payment confirmed");
    expect([state(), stock()]).toEqual(["CONFIRMED/PAID", HELD]);
    expect(summaries()).toEqual(["Order #1001: payment confirmed (INSTAPAY, ref REF1)"]);
    expect(env.mails.map((m) => m.event)).toEqual(["PAYMENT_CONFIRMED"]);
  });

  it("confirmation that fails while cancellation waits: the cancellation goes through once", async () => {
    seed();
    const [a, b] = await overlap(confirm, () => cancel(), { failFirst: true });
    expect(a).toBe("threw: first commit failed");
    expect(b).toBe("ok: Order updated");
    expect([state(), stock(), env.db.audits.length]).toEqual(["CANCELLED/AWAITING_VERIFICATION", FREE, 1]);
    expect(env.mails.map((m) => m.event)).toEqual(["CANCELLED"]);
  });
});

describe("failures roll everything back", () => {
  for (const [label, op] of [
    ["the transaction cannot start (database unavailable)", "transaction.begin"],
    ["the conditional update fails", "order.updateMany"],
    ["reading the order fails", "order.findUniqueOrThrow"],
    ["the audit entry fails", "auditLog.create"],
    ["the commit fails", "transaction.commit"],
  ]) {
    it(label, async () => {
      seed();
      const before = snapshot();
      env.db.control.fail.set(op, 0);
      expect(await outcome(confirm)).toBe(`threw: injected failure: ${op}`);
      expect(snapshot()).toBe(before);
      expect([state(), stock()]).toEqual(["PENDING/AWAITING_VERIFICATION", HELD]);
      expect(env.db.control.commits).toBe(0);
      expect(env.mails).toEqual([]);
      expect(env.revalidated).toEqual([]);

      // Once the failure clears, the same confirmation works, exactly once.
      env.db.control.fail.clear();
      expect(await outcome(confirm)).toBe("ok: Payment confirmed");
      expect([env.db.audits.length, env.mails.length, stock()]).toEqual([1, 1, HELD]);
    });
  }

  it("the audit entry is not visible before the payment change commits", async () => {
    seed();
    let seenBeforeCommit = "";
    env.db.control.beforeCommit = async () => void (seenBeforeCommit = `${state()} audits=${env.db.audits.length}`);
    await outcome(confirm);
    expect(seenBeforeCommit).toBe("PENDING/AWAITING_VERIFICATION audits=0");
    expect([state(), env.db.audits.length]).toEqual(["CONFIRMED/PAID", 1]);
  });
});
