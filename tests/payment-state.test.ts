/**
 * Payment status can't be overwritten by out-of-date requests: "Not received", screenshot attachment
 * and the admin order form. Isolated: the database is the in-memory model in helpers/fake-order-db.ts.
 * Results for overlapping requests depend on that model and are NOT proof of real PostgreSQL behaviour.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeOrderDb } from "./helpers/fake-order-db";

type FakeDb = ReturnType<typeof import("./helpers/fake-order-db").createFakeOrderDb>;
const env = vi.hoisted(() => ({
  db: null as unknown as FakeDb,
  mails: [] as string[],
  events: [] as string[],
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
vi.mock("@/lib/notify", () => ({ notifyOrderStatus: async (_o: unknown, event: string) => void env.mails.push(event) }));
vi.mock("@/lib/realtime", () => ({ publishAdminEvent: async (e: { type: string }) => void env.events.push(e.type) }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => true }));
// The upload exists in storage (the check before attaching); nothing else of storage is used.
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ list: async () => ({ data: [{ name: "new.png" }], error: null }) }) } }),
}));
vi.mock("@/lib/catalog", () => ({ CATALOG_TAG: "catalog" }));
vi.mock("@/lib/prisma/client", () => ({
  prisma: new Proxy({}, { get: (_t, key) => (key === "then" ? undefined : env.db.prisma[key as keyof FakeDb["prisma"]]) }),
}));

import { confirmPayment, rejectPayment, updateOrder } from "@/app/admin/(panel)/orders/actions";
import { attachPaymentProof } from "@/app/checkout/payment-actions";

const ID = "o1";
const HELD = { a: 8, b: 4, used: 1 };
const FREE = { a: 10, b: 5, used: 0 };
const NEW_PROOF = `orders/${ID}/new.png`;

function seed(paymentStatus = "AWAITING_VERIFICATION", status = "PENDING") {
  const released = status === "CANCELLED" || status === "REFUNDED";
  env.db.committed.set(`order:${ID}`, {
    id: ID, number: 1001, status, paymentStatus, paidAt: paymentStatus === "PAID" ? new Date(0) : null, updatedAt: new Date(0),
    paymentMethod: "INSTAPAY", paymentReference: "REF1", paymentProof: null, internalNote: "old note",
    email: "c@test", phone: "01012345678", customerName: "C", couponCode: "SAVE",
    items: [
      { variantId: "vA", quantity: 2, name: "Hoodie", size: "L" },
      { variantId: "vB", quantity: 1, name: "Pants", size: "M" },
    ],
  });
  env.db.committed.set("variant:vA", { stock: released ? 10 : 8 });
  env.db.committed.set("variant:vB", { stock: released ? 5 : 4 });
  env.db.committed.set("coupon:SAVE", { id: "c1", usedCount: released ? 0 : 1, maxUses: 5 });
}

const order = () => env.db.committed.get(`order:${ID}`) as Record<string, unknown>;
const state = () => `${order().status}/${order().paymentStatus}`;
const stock = () => ({
  a: env.db.committed.get("variant:vA")!.stock,
  b: env.db.committed.get("variant:vB")!.stock,
  used: env.db.committed.get("coupon:SAVE")!.usedCount,
});
const snapshot = () => JSON.stringify([[...env.db.committed], env.db.audits]);

async function outcome(action: () => Promise<unknown>) {
  try {
    const value = await action();
    return JSON.stringify(value);
  } catch (e) {
    const url = (e as { url?: string }).url;
    if (!url) return `threw: ${(e as Error).message}`;
    const q = new URL(url, "http://x").searchParams;
    return q.has("ok") ? `ok: ${q.get("ok")}` : `error: ${q.get("error")}`;
  }
}

const confirm = () => confirmPayment(ID);
const reject = () => rejectPayment(ID);
const attach = () => attachPaymentProof({ number: 1001, contact: "c@test" }, NEW_PROOF);

/** The admin order form exactly as the page would render it now. Call it early to get a stale form. */
function loadForm(changes: Record<string, string> = {}) {
  const f = new FormData();
  f.set("status", order().status as string);
  f.set("paymentStatus", order().paymentStatus as string);
  f.set("internalNote", (order().internalNote as string) ?? "");
  f.set("expectedStatus", order().status as string);
  f.set("expectedUpdatedAt", (order().updatedAt as Date).toISOString());
  for (const [k, v] of Object.entries(changes)) f.set(k, v);
  return () => updateOrder(ID, f);
}

/** Holds the first request just before COMMIT until the second waits on its row lock (or finishes). */
async function overlap(first: () => Promise<unknown>, second: () => Promise<unknown>) {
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
  const a = outcome(first);
  await reached;
  control.onBlocked = () => open();
  const b = outcome(second);
  void b.finally(() => open());
  const results = await Promise.all([a, b]);
  expect(control.blocked, "the second request must really have overlapped").toBeGreaterThan(0);
  return results;
}

/** Runs `between` after the upload action has passed its payment check but before it writes. */
function afterAttachCheck(between: () => Promise<unknown>) {
  const real = env.db.prisma.order.findFirst;
  env.db.prisma.order.findFirst = async (args) => {
    const found = await real(args);
    env.db.prisma.order.findFirst = real;
    await outcome(between);
    return found;
  };
}

const REJECT_REFUSED = /^error: Nothing was changed: this payment is already paid, refunded or marked/;
const STALE = /^error: This order was changed/;
const ATTACH_REFUSED = /payment was just updated, so the screenshot wasn't attached/;

beforeEach(() => {
  env.db = createFakeOrderDb();
  env.mails.length = env.events.length = env.revalidated.length = 0;
});

describe("rejectPayment (Not received)", () => {
  for (const from of ["UNPAID", "AWAITING_VERIFICATION"]) {
    it(`marks ${from} as FAILED with one audit entry; order status, stock and coupon unchanged`, async () => {
      seed(from);
      expect(await outcome(reject)).toBe("ok: Payment marked as not received");
      expect([state(), stock()]).toEqual(["PENDING/FAILED", HELD]);
      expect(env.db.audits.map((a) => a.summary)).toEqual(["Order #1001: payment could not be verified"]);
    });
  }

  for (const [payment, status, expected] of [
    ["PAID", "CONFIRMED", HELD],
    ["PAID", "PENDING", HELD],
    ["REFUNDED", "REFUNDED", FREE],
    ["REFUNDED", "CANCELLED", FREE],
    ["FAILED", "PENDING", HELD],
  ] as const) {
    it(`does not touch a ${status} order with payment ${payment}`, async () => {
      seed(payment, status);
      const before = snapshot();
      expect(await outcome(reject)).toMatch(REJECT_REFUSED);
      expect(snapshot()).toBe(before);
      expect(stock()).toEqual(expected);
      expect(env.revalidated).toEqual([]);
    });
  }

  for (const op of ["transaction.begin", "order.updateMany", "order.findUniqueOrThrow", "auditLog.create", "transaction.commit"]) {
    it(`a failure at ${op} changes nothing`, async () => {
      seed();
      const before = snapshot();
      env.db.control.fail.set(op, 0);
      expect(await outcome(reject)).toBe(`threw: injected failure: ${op}`);
      expect(snapshot()).toBe(before);
      expect(env.revalidated).toEqual([]);
    });
  }

  it("confirmation first, rejection waiting: stays Paid", async () => {
    seed();
    const [a, b] = await overlap(confirm, reject);
    expect(a).toBe("ok: Payment confirmed");
    expect(b).toMatch(REJECT_REFUSED);
    expect([state(), stock(), env.db.audits.length]).toEqual(["CONFIRMED/PAID", HELD, 1]);
  });

  it("rejection first, confirmation waiting: the later confirmation applies to the failed payment", async () => {
    // Existing rule: "You can still confirm the payment later."
    seed();
    const [a, b] = await overlap(reject, confirm);
    expect([a, b]).toEqual(["ok: Payment marked as not received", "ok: Payment confirmed"]);
    expect([state(), stock(), env.db.audits.length]).toEqual(["CONFIRMED/PAID", HELD, 2]);
  });
});

describe("attachPaymentProof", () => {
  for (const from of ["UNPAID", "AWAITING_VERIFICATION", "FAILED"]) {
    it(`attaches to a ${from} payment and asks for verification`, async () => {
      seed(from);
      expect(await outcome(attach)).toBe('{"ok":true}');
      expect([state(), order().paymentProof, stock()]).toEqual(["PENDING/AWAITING_VERIFICATION", NEW_PROOF, HELD]);
      expect(env.events).toEqual(["payment.proof"]);
    });
  }

  for (const settled of ["PAID", "REFUNDED"]) {
    it(`is refused by the existing check when payment is already ${settled}`, async () => {
      seed(settled, "CONFIRMED");
      const before = snapshot();
      expect(await outcome(attach)).toContain("couldn't attach that file");
      expect(snapshot()).toBe(before);
    });
  }

  it("payment confirmed between the check and the write: stays Paid", async () => {
    seed();
    afterAttachCheck(confirm);
    expect(await outcome(attach)).toMatch(ATTACH_REFUSED);
    expect([state(), order().paymentProof, stock()]).toEqual(["CONFIRMED/PAID", null, HELD]);
    expect(env.events).toEqual([]);
    expect(env.revalidated).toEqual(["/admin/orders"]); // from the confirmation only
  });

  it("payment refunded between the check and the write: stays Refunded", async () => {
    seed();
    afterAttachCheck(loadForm({ status: "REFUNDED", paymentStatus: "REFUNDED" }));
    expect(await outcome(attach)).toMatch(ATTACH_REFUSED);
    expect([state(), order().paymentProof, stock()]).toEqual(["REFUNDED/REFUNDED", null, FREE]);
  });

  it("confirmation holding the row while the upload writes: stays Paid", async () => {
    seed();
    const [a, b] = await overlap(confirm, attach);
    expect(a).toBe("ok: Payment confirmed");
    expect(b).toMatch(ATTACH_REFUSED);
    expect(state()).toBe("CONFIRMED/PAID");
  });

  it("a database failure during the write leaves the order unchanged", async () => {
    seed();
    const before = snapshot();
    env.db.control.fail.set("order.updateMany", 0);
    expect(await outcome(attach)).toContain("couldn't process your screenshot");
    expect(snapshot()).toBe(before);
    expect(env.events).toEqual([]);
  });
});

describe("admin order form with out-of-date data", () => {
  const staleIsRefused = async (change: () => Promise<unknown>, edit: Record<string, string> = { internalNote: "my note" }) => {
    const stale = loadForm(edit);
    await outcome(change);
    const before = snapshot();
    env.mails.length = 0;
    expect(await outcome(stale)).toMatch(STALE);
    expect(snapshot()).toBe(before);
    expect(env.mails).toEqual([]);
  };

  it("after a payment confirmation", async () => {
    seed();
    await staleIsRefused(confirm);
    expect(state()).toBe("CONFIRMED/PAID");
  });

  it("after 'Not received', which does not change the order status", async () => {
    seed();
    await staleIsRefused(reject);
    expect(state()).toBe("PENDING/FAILED");
  });

  it("after a screenshot upload, which does not change either status", async () => {
    seed();
    await staleIsRefused(attach);
    expect(order().paymentProof).toBe(NEW_PROOF);
  });

  it("after another admin marked it Paid without changing the order status", async () => {
    seed();
    await staleIsRefused(loadForm({ paymentStatus: "PAID" }));
    expect([state(), order().internalNote]).toEqual(["PENDING/PAID", "old note"]);
  });

  it("after another admin changed only the note", async () => {
    seed();
    await staleIsRefused(loadForm({ internalNote: "theirs" }), { internalNote: "mine" });
    expect(order().internalNote).toBe("theirs");
  });

  it("a stale cancellation releases nothing, and a fresh one releases once", async () => {
    seed();
    await staleIsRefused(loadForm({ paymentStatus: "PAID" }), { status: "CANCELLED" });
    expect(stock()).toEqual(HELD);
    expect(await outcome(loadForm({ status: "CANCELLED" }))).toBe("ok: Order updated");
    expect([state(), stock()]).toEqual(["CANCELLED/PAID", FREE]);
  });

  it("two admins saving at the same moment: only the first is saved", async () => {
    seed();
    const paid = loadForm({ paymentStatus: "PAID" });
    const note = loadForm({ internalNote: "second" });
    const [a, b] = await overlap(paid, note);
    expect(a).toBe("ok: Order updated");
    expect(b).toMatch(STALE);
    expect([state(), order().internalNote, env.db.audits.length]).toEqual(["PENDING/PAID", "old note", 1]);
  });

  it("an upload holding the row while a stale form saves: the form is refused", async () => {
    seed("FAILED");
    const stale = loadForm({ internalNote: "mine" });
    // attach is one autocommit statement; hold it just before it commits.
    const [a, b] = await overlap(attach, stale);
    expect(a).toBe('{"ok":true}');
    expect(b).toMatch(STALE);
    expect(state()).toBe("PENDING/AWAITING_VERIFICATION");
  });

  it("a form without a valid version is refused", async () => {
    seed();
    const before = snapshot();
    for (const bad of ["", "not-a-date"]) {
      expect(await outcome(loadForm({ expectedUpdatedAt: bad }))).toBe("error: Reload the page and try again.");
    }
    expect(snapshot()).toBe(before);
  });

  it("an emptied internal note is cleared; a form without the field leaves it alone", async () => {
    seed();
    await outcome(loadForm({ internalNote: "" }));
    expect(order().internalNote).toBeNull();
    seed();
    const withoutNote = new FormData();
    for (const [k, v] of Object.entries({ status: "PENDING", paymentStatus: "UNPAID", expectedStatus: "PENDING", expectedUpdatedAt: new Date(0).toISOString() })) withoutNote.set(k, v);
    await outcome(() => updateOrder(ID, withoutNote));
    expect(order().internalNote).toBe("old note");
  });

  it("a freshly loaded form still saves payment changes", async () => {
    seed();
    await outcome(reject);
    expect(await outcome(loadForm({ paymentStatus: "PAID" }))).toBe("ok: Order updated");
    expect([state(), stock()]).toEqual(["PENDING/PAID", HELD]);
    expect(env.mails).toEqual(["PAYMENT_CONFIRMED"]);
  });
});
