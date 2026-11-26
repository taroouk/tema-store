/** Server-side regression tests for sign-in outages, accounts, logs, payment proof, export and order notes. All mocked. */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Err = { name?: string; status?: number; message?: string } | null;
const env = vi.hoisted(() => ({
  getUser: { user: { id: "u1" } as { id: string } | null, error: null as Err },
  signIn: { user: { id: "u1" } as { id: string } | null, error: null as Err },
  signedOut: 0,
  dbFail: new Set<string>(),
  writes: [] as string[],
  auth: { createError: null as Err, deleteError: null as Err, updateError: null as Err, deleted: [] as string[], passwordChanges: 0 },
  list: { data: [{ name: "a.png" }] as { name: string }[] | null, error: null as Err, throws: false },
  rows: 3,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (f: unknown) => f, updateTag: () => {}, revalidatePath: () => {} }));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("redirect"), { url });
  },
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/realtime", () => ({ publishAdminEvent: async () => {} }));
const sessionClient = {
  auth: {
    getUser: async () => ({ data: { user: env.getUser.user }, error: env.getUser.error }),
    signInWithPassword: async () => ({ data: { user: env.signIn.user }, error: env.signIn.error }),
    signOut: async () => void env.signedOut++,
  },
};
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => sessionClient }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => sessionClient }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => sessionClient }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        createUser: async () => ({ data: { user: env.auth.createError ? null : { id: "new-user" } }, error: env.auth.createError }),
        deleteUser: async (id: string) => (env.auth.deleted.push(id), { error: env.auth.deleteError }),
        updateUserById: async () => (env.auth.passwordChanges++, { error: env.auth.updateError }),
      },
    },
    storage: {
      createBucket: async () => ({ error: null }),
      from: () => ({
        list: async () => {
          if (env.list.throws) throw new Error("storage LEAKHOST");
          return { data: env.list.data, error: env.list.error };
        },
        createSignedUploadUrl: async () => ({ data: { token: "t" }, error: null }),
      }),
    },
  }),
}));
vi.mock("@/lib/prisma/client", () => {
  const admin = { id: "u1", email: "a@test", name: "A", role: "SUPER_ADMIN", isActive: true };
  const order = { id: "o1", number: 1, paymentMethod: "INSTAPAY", paymentStatus: "UNPAID", createdAt: new Date(0) };
  const model = (name: string, sink: string[]) =>
    new Proxy({}, {
      get: (_t, op: string) => async (args?: { take?: number }) => {
        const call = `${name}.${op}`;
        if (env.dbFail.has(call)) throw Object.assign(new Error("Can't reach LEAKHOST, customer 01099999999"), { code: "P1001" });
        if (op === "findMany") return Array.from({ length: Math.min(env.rows, args?.take ?? env.rows) }, () => ({ ...order, number: 1, email: "x@test", createdAt: new Date(0) }));
        if (op.startsWith("find")) return name === "order" ? order : admin;
        if (op === "count") return 2;
        sink.push(call);
        return op.endsWith("Many") ? { count: 1 } : admin;
      },
    });
  const client = (sink: string[]) => new Proxy({}, { get: (_t, k: string) => (k === "then" ? undefined : model(k, sink)) });
  return {
    prisma: new Proxy({}, {
      get: (_t, k: string) => {
        if (k === "then") return undefined;
        if (k !== "$transaction") return model(k, env.writes);
        return async (work: (tx: unknown) => Promise<unknown>) => {
          const pending: string[] = [];
          const result = await work(client(pending));
          env.writes.push(...pending);
          return result;
        };
      },
    }),
  };
});

import { createAdmin, updateAdmin } from "@/app/admin/(panel)/admins/actions";
import { changePassword } from "@/app/admin/(panel)/profile/actions";
import { GET as exportGet } from "@/app/admin/export/[kind]/route";
import { signIn } from "@/app/admin/login/actions";
import { attachPaymentProof, createProofTicket } from "@/app/checkout/payment-actions";
import { isAuthOutage } from "@/lib/auth/outage";
import { getAdmin } from "@/lib/auth/session";
import { sendEmail } from "@/lib/notify";
import { proxy } from "@/proxy";
import { NextRequest } from "next/server";

const OUTAGE = { name: "AuthRetryableFetchError", status: 0, message: "fetch failed" };
const WRONG = { name: "AuthApiError", status: 400, message: "Invalid login credentials" };
const form = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};
async function flash(action: () => Promise<unknown>) {
  try {
    await action();
  } catch (e) {
    const url = (e as { url?: string }).url;
    if (!url) return `threw: ${(e as Error).message}`;
    const q = new URL(url, "http://x").searchParams;
    return q.get("ok") ? `ok: ${q.get("ok")}` : q.get("error") ? `error: ${q.get("error")}` : url;
  }
  return "returned";
}
const logs: string[] = [];

beforeEach(() => {
  logs.length = env.writes.length = env.auth.deleted.length = 0;
  env.dbFail.clear();
  Object.assign(env, { signedOut: 0, rows: 3 });
  Object.assign(env.getUser, { user: { id: "u1" }, error: null });
  Object.assign(env.signIn, { user: { id: "u1" }, error: null });
  Object.assign(env.auth, { createError: null, deleteError: null, updateError: null, passwordChanges: 0 });
  Object.assign(env.list, { data: [{ name: "a.png" }], error: null, throws: false });
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" ")));
});

describe("M1: sign-in outages", () => {
  const login = () => signIn(form({ email: "a@test.com", password: "x" }));

  it("classifies network and server errors as outages, credential errors as not", () => {
    expect([OUTAGE, { status: 503 }].map(isAuthOutage)).toEqual([true, true]);
    expect([WRONG, { status: 429 }, null].map(isAuthOutage)).toEqual([false, false, false]);
  });
  it("login says unavailable during an outage, and 'invalid' only for bad credentials", async () => {
    Object.assign(env.signIn, { user: null, error: OUTAGE });
    expect(await flash(login)).toMatch(/temporarily unavailable/);
    env.signIn.error = WRONG;
    expect(await flash(login)).toBe("error: Invalid email or password");
  });
  it("a database failure after sign-in signs out again and says unavailable", async () => {
    env.dbFail.add("adminUser.findUnique");
    expect(await flash(login)).toMatch(/temporarily unavailable/);
    expect(env.signedOut).toBe(1);
  });
  it("session check fails closed with an outage error instead of 'signed out'", async () => {
    Object.assign(env.getUser, { user: null, error: OUTAGE });
    await expect(getAdmin()).rejects.toThrow("temporarily unavailable");
  });
  it("proxy denies with 503 during an outage, and still redirects a signed-out visitor", async () => {
    const request = () => new NextRequest("http://localhost/admin/orders");
    Object.assign(env.getUser, { user: null, error: OUTAGE });
    expect((await proxy(request())).status).toBe(503);
    env.getUser.error = { name: "AuthSessionMissingError", status: 400 };
    expect((await proxy(request())).headers.get("location")).toContain("/admin/login");
  });
  it("password change does not call an outage a wrong password", async () => {
    env.signIn.error = OUTAGE;
    const f = form({ current: "old-password-1", next: "new-password-22", confirm: "new-password-22" });
    expect(await flash(() => changePassword(f))).toMatch(/temporarily unavailable/);
    expect(env.auth.passwordChanges).toBe(0);
  });
  it("a changed password is reported as changed even if the log entry fails", async () => {
    env.dbFail.add("auditLog.create");
    const f = form({ current: "old-password-1", next: "new-password-22", confirm: "new-password-22" });
    expect(await flash(() => changePassword(f))).toBe("ok: Password changed");
  });
});

describe("M4: admin accounts across two systems", () => {
  const create = () => createAdmin(form({ email: "n@test.com", name: "N", password: "long-password-1", role: "ADMIN" }));
  const update = () => updateAdmin("u2", form({ role: "ADMIN", isActive: "on", password: "long-password-1" }));

  it("removes the new sign-in account when saving the admin fails", async () => {
    env.dbFail.add("auditLog.create");
    expect(await flash(create)).toBe("error: The admin was not created. Try again.");
    expect([env.auth.deleted, env.writes]).toEqual([["new-user"], []]);
  });
  it("says so when that cleanup also fails", async () => {
    env.dbFail.add("adminUser.create");
    env.auth.deleteError = { message: "no" };
    expect(await flash(create)).toMatch(/sign-in account was left behind/);
  });
  it("does not put provider text in the page address", async () => {
    env.auth.createError = { message: "internal detail LEAKHOST" };
    expect(await flash(create)).toBe("error: Could not create the sign-in account. Try again.");
  });
  it("a database failure on update leaves the password untouched", async () => {
    env.dbFail.add("adminUser.update");
    expect(await flash(update)).toMatch(/^threw/);
    expect(env.auth.passwordChanges).toBe(0);
  });
  it("a password failure after saving says exactly what happened", async () => {
    env.auth.updateError = { message: "weak" };
    expect(await flash(update)).toBe("error: Role and status were saved, but the password was NOT changed. Try the password again.");
    expect(env.writes).toEqual(["adminUser.update", "auditLog.create"]);
  });
});

describe("M5: payment proof", () => {
  const ref = { number: 1, contact: "x@test.com" };
  const attach = (path = "orders/o1/a.png") => attachPaymentProof(ref, path);

  it("attaches only a file that is really in storage", async () => {
    expect(await attach()).toEqual({ ok: true });
    env.writes.length = 0;
    env.list.data = [{ name: "a.png.partial" }];
    expect((await attach()).error).toMatch(/didn't finish uploading/);
    expect((await attach("orders/o1/")).ok).toBe(false);
    expect(env.writes).toEqual([]);
  });
  for (const [label, set] of [
    ["storage returns an error", () => (env.list.error = { name: "StorageError" })],
    ["storage throws", () => (env.list.throws = true)],
    ["the database is down", () => env.dbFail.add("order.findFirst")],
  ] as const) {
    it(`gives a plain message when ${label}`, async () => {
      set();
      const r = await attach();
      expect(r).toEqual({ ok: false, error: "We couldn't process your screenshot right now. Please try again in a few minutes." });
      expect(env.writes).toEqual([]);
      expect(logs.join(" ")).not.toMatch(/LEAKHOST|0109999/);
    });
  }
  it("the upload ticket also fails with a plain message", async () => {
    env.dbFail.add("order.findFirst");
    expect(await createProofTicket(ref, "image/png", 100)).toMatchObject({ ok: false, error: expect.stringContaining("right now") });
  });
});

describe("M7: export", () => {
  const get = async (kind = "orders") => {
    const res = await exportGet(new Request("http://x"), { params: Promise.resolve({ kind }) });
    return { status: res.status, body: await res.text() };
  };
  it("returns the CSV and records who exported", async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(env.writes).toEqual(["auditLog.create"]);
  });
  it("refuses rather than silently cutting rows off", async () => {
    env.rows = 10_001;
    const r = await get();
    expect([r.status, r.body]).toEqual([413, expect.stringContaining("nothing was exported")]);
    expect(env.writes).toEqual([]);
  });
  for (const op of ["order.findMany", "auditLog.create", "adminUser.findUnique"]) {
    it(`503 with a plain message and no file when ${op} fails`, async () => {
      env.dbFail.add(op);
      const r = await get();
      expect(r.status).toBe(503);
      expect(r.body).toBe("The export is unavailable right now. Please try again in a few minutes.");
      expect(logs.join(" ")).not.toMatch(/LEAKHOST|0109999/);
    });
  }
  it("503 during a sign-in outage; 404 for unknown or inherited names", async () => {
    expect((await get("constructor")).status).toBe(404);
    Object.assign(env.getUser, { user: null, error: OUTAGE });
    expect((await get()).status).toBe(503);
  });
});

describe("M2: logs", () => {
  it("a provider's error text, which can repeat addresses, is not logged", async () => {
    vi.stubEnv("RESEND_API_KEY", "k");
    vi.stubEnv("EMAIL_FROM", "s@test");
    vi.stubGlobal("fetch", async () => new Response("bad recipient customer@secret.test", { status: 422 }));
    expect(await sendEmail({ to: "customer@secret.test", subject: "Order for Fake Name", html: "", text: "" })).toBe(false);
    expect(logs.join(" ")).toBe("[notify] email failed with status 422");
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
});
