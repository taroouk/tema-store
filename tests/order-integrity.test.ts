/**
 * Order stock, coupon and audit integrity. Isolated: the database is the in-memory model in
 * helpers/fake-order-db.ts. Concurrency results depend on that model; see its header.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeOrderDb } from "./helpers/fake-order-db";

type FakeDb = ReturnType<typeof import("./helpers/fake-order-db").createFakeOrderDb>;
const env = vi.hoisted(() => ({ db: null as unknown as FakeDb, after: [] as unknown[], tags: [] as string[], mails: [] as string[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ updateTag: (t: string) => env.tags.push(t), revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => env.after.push(fn()) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("redirect"), { url });
  },
}));
vi.mock("@/lib/auth/session", () => ({ requireAdmin: async () => ({ id: "admin-1", email: "admin@test" }) }));
vi.mock("@/lib/notify", () => ({ notifyOrderStatus: async (_o: unknown, event: string) => void env.mails.push(event) }));
vi.mock("@/lib/catalog", () => ({ CATALOG_TAG: "catalog" }));
vi.mock("@/lib/prisma/client", () => ({
  prisma: new Proxy({}, { get: (_t, key) => (key === "then" ? undefined : env.db.prisma[key as keyof FakeDb["prisma"]]) }),
}));

import { deleteOrder, updateOrder } from "@/app/admin/(panel)/orders/actions";

const ID = "o1";
// While the order holds its stock: variants A=8, B=4 and the coupon has 1 use. Released: A=10, B=5, 0 uses.
const HELD = { a: 8, b: 4, used: 1 };
const FREE = { a: 10, b: 5, used: 0 };

function seed(status = "PENDING", { stockA = status === "CANCELLED" || status === "REFUNDED" ? 10 : 8, maxUses = 5 as number | null } = {}) {
  const released = status === "CANCELLED" || status === "REFUNDED";
  const order = (id: string, number: number) => ({
    id, number, status, updatedAt: new Date(0), paymentStatus: "UNPAID", paidAt: null, email: "c@test", customerName: "C", couponCode: "SAVE",
    items: [
      { variantId: "vB", quantity: 1, name: "Pants", size: "M" },
      { variantId: "vA", quantity: 2, name: "Hoodie", size: "L" },
    ],
  });
  env.db.committed.set(`order:${ID}`, order(ID, 1001));
  env.db.committed.set("variant:vA", { stock: stockA });
  env.db.committed.set("variant:vB", { stock: released ? 5 : 4 });
  env.db.committed.set("coupon:SAVE", { id: "c1", usedCount: released ? 0 : 1, maxUses });
}

const row = (key: string) => env.db.committed.get(key)!;
const stock = () => ({ a: row("variant:vA").stock, b: row("variant:vB").stock, used: row("coupon:SAVE").usedCount });
const status = () => env.db.committed.get(`order:${ID}`)?.status ?? "DELETED";
const snapshot = () => JSON.stringify([[...env.db.committed], env.db.audits]);

/** Runs an action and returns the flash message it redirected with. */
async function flash(action: Promise<unknown>) {
  try {
    await action;
  } catch (e) {
    const url = (e as { url?: string }).url;
    if (!url) throw e;
    const q = new URL(url, "http://x").searchParams;
    return q.has("ok") ? `ok: ${q.get("ok")}` : `error: ${q.get("error")}`;
  }
  throw new Error("expected a redirect");
}

function save(to: string, seen: string | null = status(), paymentStatus = "UNPAID") {
  const f = new FormData();
  f.set("status", to);
  f.set("paymentStatus", paymentStatus);
  if (seen !== null) f.set("expectedStatus", seen);
  const loaded = env.db.committed.get(`order:${ID}`)?.updatedAt as Date | undefined;
  f.set("expectedUpdatedAt", (loaded ?? new Date(0)).toISOString());
  return updateOrder(ID, f);
}

/**
 * Runs two requests so that they overlap: the first is held just before COMMIT until the second is
 * stuck waiting for one of its row locks (or has finished). Returns both outcomes.
 */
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
  const a = flash(first()).catch((e: Error) => `threw: ${e.message}`);
  await reached;
  control.onBlocked = () => open();
  const b = flash(second()).catch((e: Error) => `threw: ${e.message}`);
  void b.finally(() => open());
  const results = await Promise.all([a, b]);
  return { results, blocked: control.blocked as number };
}

beforeEach(() => {
  env.db = createFakeOrderDb();
  env.after.length = env.tags.length = env.mails.length = 0;
});

describe("cancel, reactivate, cancel (H1)", () => {
  it("cancelling once returns the stock and the coupon use once", async () => {
    seed();
    expect(await flash(save("CANCELLED"))).toBe("ok: Order updated");
    expect([status(), stock()]).toEqual(["CANCELLED", FREE]);
    expect(env.db.audits.map((a) => a.summary)).toEqual(["Order #1001: PENDING → CANCELLED, payment UNPAID"]);
    expect(env.mails).toEqual(["CANCELLED"]);
  });

  it("saving an already cancelled order as cancelled again changes no stock", async () => {
    seed();
    await flash(save("CANCELLED"));
    expect(await flash(save("CANCELLED"))).toBe("ok: Order updated");
    expect(stock()).toEqual(FREE);
    expect(env.mails).toEqual(["CANCELLED"]);
  });

  it("a repeated submit of the old form is refused and changes nothing", async () => {
    seed();
    await flash(save("CANCELLED"));
    const before = snapshot();
    expect(await flash(save("CANCELLED", "PENDING"))).toMatch(/^error: This order was changed/);
    expect(snapshot()).toBe(before);
  });

  it("cancel → reactivate → cancel ends with the stock returned exactly once", async () => {
    seed();
    await flash(save("CANCELLED"));
    expect(await flash(save("PENDING"))).toBe("ok: Order updated");
    expect(stock()).toEqual(HELD);
    await flash(save("CANCELLED"));
    expect(stock()).toEqual(FREE);
    for (let i = 0; i < 3; i++) {
      await flash(save("CONFIRMED"));
      await flash(save("REFUNDED"));
    }
    expect(stock()).toEqual(FREE);
  });

  it("an out-of-date tab cannot reactivate a cancelled order", async () => {
    seed();
    await flash(save("CANCELLED"));
    const before = snapshot();
    expect(await flash(save("PENDING", "PENDING"))).toMatch(/^error: This order was changed/);
    expect(snapshot()).toBe(before);
  });

  it("a form without the loaded status is refused", async () => {
    seed();
    expect(await flash(save("CANCELLED", null))).toBe("error: Reload the page and try again.");
    expect([status(), stock()]).toEqual(["PENDING", HELD]);
  });

  it("every status change keeps stock and coupon usage consistent with the status", async () => {
    const ALL = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED", "REFUNDED"];
    for (const from of ALL) {
      for (const to of ALL) {
        env.db = createFakeOrderDb();
        seed(from);
        expect(await flash(save(to)), `${from} → ${to}`).toBe("ok: Order updated");
        expect(stock(), `${from} → ${to}`).toEqual(to === "CANCELLED" || to === "REFUNDED" ? FREE : HELD);
      }
    }
  });

  it("deleting returns stock only if the order still held it", async () => {
    for (const from of ["PENDING", "SHIPPED", "CANCELLED", "REFUNDED"]) {
      env.db = createFakeOrderDb();
      seed(from);
      expect(await flash(deleteOrder(ID))).toBe("ok: Order #1001 deleted");
      expect([status(), stock()], from).toEqual(["DELETED", FREE]);
    }
    expect(await flash(deleteOrder(ID))).toBe("error: This order was already deleted.");
    expect(stock()).toEqual(FREE);
  });
});

describe("reactivation that cannot be covered", () => {
  const refusedUnchanged = async (message: RegExp) => {
    const before = snapshot();
    expect(await flash(save("PENDING"))).toMatch(message);
    expect(snapshot()).toBe(before);
    expect(env.tags).toEqual([]);
    expect(env.mails).toEqual([]);
  };

  it("not enough stock: refused, and the other line is not taken either", async () => {
    seed("CANCELLED", { stockA: 1 }); // vA needs 2; vB (processed after vA) has plenty
    await refusedUnchanged(/not enough stock for "Hoodie" \(size L\), 2 needed/);
  });

  it("second line short: the first line's reservation is rolled back", async () => {
    seed("CANCELLED");
    env.db.committed.set("variant:vB", { stock: 0 });
    await refusedUnchanged(/not enough stock for "Pants"/);
  });

  it("coupon fully used: refused, and the stock is rolled back", async () => {
    seed("CANCELLED", { maxUses: 1 });
    env.db.committed.set("coupon:SAVE", { id: "c1", usedCount: 1, maxUses: 1 });
    await refusedUnchanged(/coupon SAVE has no uses left/);
  });

  it("a size removed from the catalog: refused", async () => {
    seed("CANCELLED");
    row(`order:${ID}`).items![0].variantId = null;
    await refusedUnchanged(/no longer exists in the catalog/);
  });

  it("a deleted coupon does not block reactivation", async () => {
    seed("CANCELLED");
    env.db.committed.delete("coupon:SAVE");
    expect(await flash(save("PENDING"))).toBe("ok: Order updated");
    expect(row("variant:vA").stock).toBe(8);
  });
});

describe("simultaneous requests (H2, on the database model)", () => {
  const once = async (first: () => Promise<unknown>, second: () => Promise<unknown>) => {
    const r = await overlap(first, second);
    expect(r.blocked, "the second request must really have overlapped").toBeGreaterThan(0);
    expect(r.results.filter((m) => m.startsWith("ok:"))).toHaveLength(1);
    expect(env.db.audits).toHaveLength(1);
    return r.results;
  };

  it("two cancellations: one wins, stock and coupon are returned once", async () => {
    seed();
    const [, loser] = await once(() => save("CANCELLED", "PENDING"), () => save("CANCELLED", "PENDING"));
    expect(loser).toMatch(/^error: This order was changed/);
    expect(stock()).toEqual(FREE);
    expect(env.mails).toEqual(["CANCELLED"]);
  });

  it("cancel and refund together release once", async () => {
    seed();
    await once(() => save("CANCELLED", "PENDING"), () => save("REFUNDED", "PENDING"));
    expect([status(), stock()]).toEqual(["CANCELLED", FREE]);
  });

  it("cancel while deleting releases once", async () => {
    seed();
    await once(() => save("CANCELLED", "PENDING"), () => deleteOrder(ID));
    expect([status(), stock()]).toEqual(["CANCELLED", FREE]);
  });

  it("delete while cancelling releases once", async () => {
    seed();
    await once(() => deleteOrder(ID), () => save("CANCELLED", "PENDING"));
    expect([status(), stock()]).toEqual(["DELETED", FREE]);
  });

  it("two deletes release once", async () => {
    seed();
    await once(() => deleteOrder(ID), () => deleteOrder(ID));
    expect(stock()).toEqual(FREE);
  });

  it("two reactivations reserve once", async () => {
    seed("CANCELLED");
    await once(() => save("PENDING", "CANCELLED"), () => save("CONFIRMED", "CANCELLED"));
    expect([status(), stock()]).toEqual(["PENDING", HELD]);
  });

  it("if the first cancellation fails, the waiting one can still cancel, once", async () => {
    seed();
    env.db.control.fail.set("auditLog.create", 0);
    const r = await overlapWithFailingFirst();
    expect(r).toEqual([expect.stringMatching(/^threw: injected/), "ok: Order updated"]);
    expect([status(), stock(), env.db.audits.length]).toEqual(["CANCELLED", FREE, 1]);
  });

  async function overlapWithFailingFirst() {
    // Hold the first request at its audit step, start the second, then let the first fail.
    const { control } = env.db;
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const realTx = env.db.prisma.$transaction;
    let calls = 0;
    env.db.prisma.$transaction = (fn, o) => {
      const mine = ++calls;
      return realTx(async (tx) => {
        const create = tx.auditLog.create;
        if (mine === 1)
          tx.auditLog.create = async () => {
            await gate;
            throw new Error("injected failure: audit");
          };
        else tx.auditLog.create = (args) => (control.fail.clear(), create(args));
        return fn(tx);
      }, o);
    };
    control.onBlocked = () => open();
    const a = flash(save("CANCELLED", "PENDING")).catch((e: Error) => `threw: ${e.message}`);
    while (!control.log.includes("coupon.release")) await new Promise((r) => setTimeout(r, 1));
    const b = flash(save("CANCELLED", "PENDING"));
    return Promise.all([a, b]);
  }
});

describe("audit and rollback (H3)", () => {
  const failsWithoutTrace = async (op: string, action: () => Promise<unknown>, succeedFirst = 0) => {
    const before = snapshot();
    env.db.control.fail.set(op, succeedFirst);
    await expect(action()).rejects.toThrow(`injected failure: ${op}`);
    expect(snapshot(), `after failing ${op}`).toBe(before);
    expect([env.db.control.commits, env.db.control.rollbacks]).toEqual([0, 1]);
    expect(env.tags).toEqual([]);
    expect(env.mails).toEqual([]);
  };

  it("audit failure rolls back a cancellation", async () => {
    seed();
    await failsWithoutTrace("auditLog.create", () => save("CANCELLED"));
  });

  it("audit failure rolls back a reactivation", async () => {
    seed("CANCELLED");
    await failsWithoutTrace("auditLog.create", () => save("PENDING"));
  });

  it("audit failure rolls back a deletion", async () => {
    seed();
    await failsWithoutTrace("auditLog.create", () => deleteOrder(ID));
  });

  for (const [op, succeedFirst] of [
    ["order.updateMany", 0],
    ["order.findUniqueOrThrow", 0],
    ["productVariant.update", 0],
    ["productVariant.update", 1],
    ["coupon.release", 0],
    ["order.update", 0],
  ] as const) {
    it(`a failure at ${op} (call ${succeedFirst + 1}) leaves nothing half done`, async () => {
      seed();
      await failsWithoutTrace(op, () => save("CANCELLED"), succeedFirst);
    });
  }

  it("a failure at the delete itself keeps the order and its stock", async () => {
    seed();
    await failsWithoutTrace("order.delete", () => deleteOrder(ID));
  });

  it("the audit entry is written inside the transaction", async () => {
    seed();
    let auditsVisibleBeforeCommit = -1;
    env.db.control.beforeCommit = async () => void (auditsVisibleBeforeCommit = env.db.audits.length);
    await flash(save("CANCELLED"));
    expect([auditsVisibleBeforeCommit, env.db.audits.length]).toEqual([0, 1]);
  });
});
