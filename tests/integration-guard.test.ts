import { describe, expect, it } from "vitest";

import { evaluateTestDb } from "./integration/test-db";

// Made-up values only. Nothing here connects to a database.
const pooler = (ref: string, port = 6543) =>
  `postgresql://postgres.${ref}:pw@aws-0-test-region.pooler.supabase.com:${port}/postgres`;
const app = [{ DATABASE_URL: pooler("liveref"), NEXT_PUBLIC_SUPABASE_URL: "https://liveref.supabase.co" }];
const check = (url: string, extra: Record<string, string> = {}) =>
  evaluateTestDb({ TEST_DATABASE_URL: url, TEST_DATABASE_CONFIRM: "disposable", ...extra }, app).status;

describe("integration test database guard", () => {
  it("stays unconfigured without a test URL, even when app URLs exist", () => {
    expect(evaluateTestDb({}, app).status).toBe("unconfigured");
  });

  it("accepts a local test database and a named, separate Supabase project", () => {
    expect(check("postgresql://u:p@127.0.0.1:5432/tema_test")).toBe("ready");
    expect(check(pooler("testref"), { TEST_DATABASE_PROJECT_REF: "testref" })).toBe("ready");
  });

  it("refuses the app's own project on any port or host form", () => {
    const named = { TEST_DATABASE_PROJECT_REF: "liveref" };
    expect(check(pooler("liveref"), named)).toBe("refused");
    expect(check(pooler("liveref", 5432), named)).toBe("refused");
    expect(check("postgresql://postgres:pw@db.liveref.supabase.co:5432/postgres", named)).toBe("refused");
  });

  it("refuses an app project hidden in the direct URL", () => {
    expect(
      check(pooler("testref"), { TEST_DATABASE_PROJECT_REF: "testref", TEST_DATABASE_DIRECT_URL: pooler("liveref", 5432) })
    ).toBe("refused");
  });

  it("refuses unnamed or unknown remote hosts and unsafe local names", () => {
    expect(check(pooler("testref"))).toBe("refused");
    expect(check("postgresql://u:p@db.example.com:5432/tema_test")).toBe("refused");
    expect(check("postgresql://u:p@localhost:5432/postgres")).toBe("refused");
  });

  it("refuses query parameters that could redirect the connection", () => {
    expect(check("postgresql://u:p@localhost:5432/tema_test?host=db.example.com")).toBe("refused");
  });

  it("requires the disposable confirmation", () => {
    expect(evaluateTestDb({ TEST_DATABASE_URL: "postgresql://u:p@localhost/tema_test" }, app).status).toBe("refused");
  });
});
