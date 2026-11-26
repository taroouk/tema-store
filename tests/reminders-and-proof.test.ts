/** H6 (reminders report real outcomes) and H7 (a storage error is not "no screenshot"). All providers mocked. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({
  stale: 1,
  dbDown: false,
  supportEmail: "owner@test",
  storage: (async () => ({ data: { signedUrl: "https://signed.example/x" }, error: null })) as () => Promise<unknown>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/settings", () => ({ getSettings: async () => ({ unpaidHoldHours: 48, supportEmail: env.supportEmail }) }));
vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    order: {
      count: async () => {
        if (env.dbDown) throw new Error("Can't reach LEAKHOST");
        return env.stale;
      },
      findMany: async () =>
        Array.from({ length: Math.min(env.stale, 50) }, (_, i) => ({ number: 1000 + i, customerName: "Fake Name", total: 500, paymentReference: "R", createdAt: new Date(0) })),
    },
  },
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ createSignedUrl: () => env.storage() }) } }) }));

import { GET } from "@/app/api/cron/transfer-reminders/route";
import { PaymentProofView } from "@/components/admin/payment-proof-view";
import { loadPaymentProof } from "@/lib/orders/payment-proof";

const logs: string[] = [];
const providers = { email: 200 as number | "throw", telegram: 200 as number | "throw", sent: [] as string[] };

beforeEach(() => {
  logs.length = 0;
  Object.assign(env, { stale: 1, dbDown: false, supportEmail: "owner@test" });
  Object.assign(providers, { email: 200, telegram: 200, sent: [] });
  for (const m of ["error", "info"] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => void logs.push(a.join(" ")));
  vi.stubEnv("CRON_SECRET", "cron-secret");
  vi.stubEnv("RESEND_API_KEY", "k");
  vi.stubEnv("EMAIL_FROM", "shop@test");
  vi.stubEnv("ORDER_NOTIFY_EMAIL", "");
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "t");
  vi.stubEnv("TELEGRAM_CHAT_ID", "c");
  vi.stubGlobal("fetch", async (url: string) => {
    const name = url.includes("resend") ? "email" : "telegram";
    providers.sent.push(name);
    const status = providers[name];
    if (status === "throw") throw new Error("network down owner@test");
    return new Response("provider says owner@test is invalid", { status });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const run = async (auth = "Bearer cron-secret") => {
  const res = await GET(new Request("http://x/api/cron/transfer-reminders", { headers: { authorization: auth } }));
  const text = await res.text();
  return [res.status, text.startsWith("{") ? JSON.parse(text) : text] as const;
};

describe("transfer reminders (H6)", () => {
  it("200 when every configured channel delivers", async () => {
    expect(await run()).toEqual([200, { stale: 1, sent: 2, failed: 0 }]);
  });
  for (const bad of [500, "throw"] as const) {
    it(`200 with a failure count when one channel fails (${bad})`, async () => {
      providers.email = bad;
      expect(await run()).toEqual([200, { stale: 1, sent: 1, failed: 1 }]);
    });
    it(`502 when every channel fails (${bad})`, async () => {
      providers.email = providers.telegram = bad;
      expect(await run()).toEqual([502, { stale: 1, sent: 0, failed: 2, error: "Every reminder channel failed" }]);
      expect(logs.join(" ")).not.toContain("owner@test");
    });
  }
  it("502 when nothing is configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    expect(await run()).toEqual([502, { stale: 1, sent: 0, failed: 0, error: "No reminder channel is configured" }]);
    expect(providers.sent).toEqual([]);
  });
  it("only configured channels count", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    expect(await run()).toEqual([200, { stale: 1, sent: 1, failed: 0 }]);
  });
  it("reports the real total beyond the 50 listed", async () => {
    env.stale = 73;
    expect((await run())[1]).toMatchObject({ stale: 73 });
  });
  it("nothing to remind: 200 and nothing sent", async () => {
    env.stale = 0;
    expect(await run()).toEqual([200, { stale: 0, sent: 0, failed: 0 }]);
    expect(providers.sent).toEqual([]);
  });
  it("database failure: 503 without details", async () => {
    env.dbDown = true;
    expect(await run()).toEqual([503, { error: "Temporarily unavailable" }]);
    expect(logs.join(" ")).not.toContain("LEAKHOST");
  });
  it("still requires the secret", async () => {
    expect((await run("Bearer wrong"))[0]).toBe(401);
  });
});

describe("payment screenshot (H7)", () => {
  const html = async (path: string | null, timeout?: number) => renderToStaticMarkup(createElement(PaymentProofView, { proof: await loadPaymentProof(path, timeout) }));

  it("shows the image when storage answers", async () => {
    env.storage = async () => ({ data: { signedUrl: "https://signed.example/x" }, error: null });
    expect(await html("orders/1/a.png")).toContain('src="https://signed.example/x"');
  });
  it("says none only when no screenshot is recorded", async () => {
    expect(await html(null)).toContain("No screenshot uploaded.");
  });
  for (const [label, storage] of [
    ["returns an error", async () => ({ data: null, error: { name: "StorageUnknownError", message: "secret detail" } })],
    ["throws", async () => { throw new Error("secret detail"); }],
    ["never answers", () => new Promise(() => {})],
  ] as const) {
    it(`when storage ${label}: uploaded but unavailable, never "No screenshot"`, async () => {
      env.storage = storage;
      const out = await html("orders/1/a.png", 20);
      expect(out).toContain("was uploaded but can&#x27;t be loaded");
      expect(out).not.toContain("No screenshot uploaded");
      expect(out + logs.join(" ")).not.toContain("secret detail");
    });
  }
});
