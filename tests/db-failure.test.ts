import { beforeEach, describe, expect, it, vi } from "vitest";

// Isolated: the database module is mocked. Nothing here connects anywhere.
const db = vi.hoisted(() => ({ run: (): Promise<unknown> => Promise.resolve() }));
const boom = () => Promise.reject(Object.assign(new Error("Can't reach LEAKHOST as LEAKUSER:LEAKPASS"), { code: "P1001" }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, updateTag: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/prisma/client", () => {
  const model = new Proxy({}, { get: () => () => db.run() });
  return { prisma: new Proxy({}, { get: (_t, key) => (key === "then" ? undefined : key === "$queryRaw" || key === "$transaction" ? () => db.run() : model) }) };
});

import { GET } from "@/app/api/health/route";
import { validateCoupon, placeOrder } from "@/app/checkout/actions";
import { getCategories, getProducts } from "@/lib/catalog";
import { sendContactMessage, subscribe, trackOrder } from "@/lib/forms/actions";
import { checkDatabase } from "@/lib/health";

const log = vi.spyOn(console, "error").mockImplementation(() => {});
const logged = () => log.mock.calls.flat().map(String).join("\n");
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};

beforeEach(() => {
  db.run = () => Promise.resolve();
  log.mockClear();
});

describe("/api/health", () => {
  it("is 200 when the database answers", async () => {
    const res = await GET();
    expect([res.status, await res.json()]).toEqual([200, { status: "ok" }]);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("is 503 without details when the query fails, and logs no error message", async () => {
    db.run = boom;
    const res = await GET();
    expect([res.status, await res.text()]).toEqual([503, '{"status":"degraded"}']);
    expect(logged()).toBe("[health] failed: Error P1001");
  });

  it("gives up on a database that never answers, then recovers", async () => {
    db.run = () => new Promise(() => {});
    expect(await checkDatabase(30)).toBe(false);
    expect(logged()).toContain("TimeoutError");
    db.run = () => Promise.resolve();
    expect(await checkDatabase(30)).toBe(true);
  });

  it("shares one query between overlapping checks", async () => {
    let queries = 0;
    db.run = () => new Promise((resolve) => (queries++, setTimeout(resolve, 10)));
    expect(await Promise.all([checkDatabase(), checkDatabase(), checkDatabase()])).toEqual([true, true, true]);
    expect(queries).toBe(1);
  });
});

describe("database outage", () => {
  beforeEach(() => {
    db.run = boom;
  });

  it("makes catalog reads fail instead of returning empty or demo data", async () => {
    await expect(getProducts()).rejects.toThrow();
    await expect(getCategories()).rejects.toThrow();
  });

  it("gives public forms and checkout a safe message", async () => {
    const results = [
      await subscribe(null, form({ email: "a@example.com" })),
      await sendContactMessage(null, form({ firstName: "A", lastName: "B", email: "a@example.com", phone: "", message: "A long enough message" })),
      await trackOrder(null, form({ number: "1", contact: "a@example.com" })),
      await validateCoupon("CODE", 500),
      await placeOrder({
        phone: "01012345678", firstName: "A", lastName: "B", governorate: "Cairo", city: "C", address: "D",
        shippingMethod: "standard", paymentMethod: "cod",
        items: [{ productId: "00000000-0000-4000-8000-000000000000", colorId: "black", size: "M", quantity: 1 }],
      }),
    ];
    for (const r of results) {
      expect(r).toBeTruthy();
      expect(JSON.stringify(r)).not.toMatch(/LEAK|P1001/);
      expect(JSON.stringify(r)).toMatch(/try again|went wrong/i);
    }
  });
});
