// @vitest-environment jsdom
/** Visitor counting. The database and network are mocked; this doesn't run the SQL on PostgreSQL. */
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  writes: [] as { sql: string; values: unknown[] }[],
  rows: [] as { day: Date; visitors: number; views: number }[],
  fail: false,
  allowed: true,
  path: "/",
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ usePathname: () => env.path }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => env.allowed }));
vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    $executeRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      if (env.fail) throw new Error('relation "SiteVisitDay" does not exist');
      env.writes.push({ sql: strings.join("?"), values });
      return 1;
    },
    siteVisitDay: {
      findMany: async () => {
        if (env.fail) throw new Error("missing table");
        return env.rows;
      },
    },
  },
}));

import { POST } from "@/app/api/visit/route";
import { Visitors } from "@/components/admin/visitors";
import { VisitBeacon } from "@/components/analytics/visit-beacon";
import { cairoDay, loadVisitStats } from "@/lib/analytics/visits";

beforeEach(() => {
  env.writes.length = env.rows.length = 0;
  env.fail = false;
  env.allowed = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A plain object: browsers forbid setting these headers on a real Request. */
const visit = (body: unknown = { newVisitor: true }, headers: Record<string, string> = {}) => {
  const all = new Map(Object.entries({ "sec-fetch-site": "same-origin", "user-agent": "Mozilla/5.0 Safari", ...headers }));
  return POST({ headers: { get: (k: string) => all.get(k) || null }, json: async () => body } as unknown as Request);
};

describe("/api/visit", () => {
  it("counts a view, and a visitor only when the browser says it is new today", async () => {
    expect((await visit()).status).toBe(204);
    await visit({ newVisitor: false });
    expect(env.writes.map((w) => [w.values[0], w.values[1], w.values[2]])).toEqual([
      [cairoDay(), 1, 1],
      [cairoDay(), 0, 0],
    ]);
    expect(env.writes[0].sql).toContain('ON CONFLICT ("day") DO UPDATE');
  });

  for (const [label, headers] of [
    ["another website", { "sec-fetch-site": "cross-site" }],
    ["no origin information", { "sec-fetch-site": "" }],
    ["a crawler", { "user-agent": "Googlebot/2.1" }],
    ["an admin's browser", { cookie: "a=1; sb-abcdef-auth-token.0=xyz" }],
  ] as const) {
    it(`ignores ${label}`, async () => {
      expect((await visit({ newVisitor: true }, headers)).status).toBe(204);
      expect(env.writes).toEqual([]);
    });
  }

  it("ignores preview deployments, rate-limited callers and bad bodies", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    await visit();
    vi.stubEnv("VERCEL_ENV", "production");
    env.allowed = false;
    await visit();
    env.allowed = true;
    await visit(null);
    await visit({ newVisitor: "yes" });
    expect(env.writes).toEqual([]);
  });

  it("still answers 204 when the table isn't there", async () => {
    env.fail = true;
    expect((await visit()).status).toBe(204);
  });
});

describe("dashboard figures", () => {
  it("uses Egypt's calendar day", () => {
    expect(cairoDay(new Date("2026-01-01T23:30:00Z"))).toBe("2026-01-02");
  });

  it("adds up the range and fills quiet days with zero", async () => {
    env.rows.push({ day: new Date("2026-01-08T00:00:00Z"), visitors: 5, views: 12 }, { day: new Date("2026-01-10T00:00:00Z"), visitors: 3, views: 4 });
    const stats = (await loadVisitStats(7, new Date("2026-01-10T12:00:00Z")))!;
    expect([stats.today, stats.visitors, stats.views, stats.days.length]).toEqual([3, 8, 16, 7]);
    expect([stats.days[0].day, stats.days[5].visitors]).toEqual(["2026-01-04", 0]);
    expect(renderToStaticMarkup(h(Visitors, { stats, range: 7 }))).toContain("Visitors today");
  });

  it("shows a notice instead of failing when the figures can't be read", async () => {
    env.fail = true;
    const stats = await loadVisitStats(7);
    expect(stats).toBeNull();
    expect(renderToStaticMarkup(h(Visitors, { stats, range: 7 }))).toContain("aren&#x27;t available");
  });
});

describe("browser beacon", () => {
  it("sends once per page, marks only the first view of the day, and skips admin pages", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    const sent: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => void sent.push(JSON.parse(init.body)));
    const root = createRoot(document.createElement("div"));
    for (const path of ["/", "/", "/men", "/admin/orders", "/track"]) {
      env.path = path;
      await act(async () => root.render(h(VisitBeacon)));
    }
    act(() => root.unmount());
    expect(sent).toEqual([{ newVisitor: true }, { newVisitor: false }, { newVisitor: false }]);
    expect([...store.values()]).toEqual([cairoDay()]);
  });
});
