/**
 * Decides whether the database integration tests may connect anywhere. See TEST-DATABASE.md.
 * Nothing here opens a connection. It fails closed: anything unrecognised is refused.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { parse } from "dotenv";

export const TEST_ENV_FILE = ".env.test.local";
/** Value of StoreSettings.storeName that only tests/integration/sql/seed.sql writes. */
export const TEST_DB_MARKER = "TEMA TEST DATABASE";

/** The app's own env files. Read only to recognise (and refuse) their databases. */
const APP_ENV_FILES = [".env", ".env.local", ".env.production", ".env.production.local"];
/** pg lets query parameters such as ?host= or ?user= override the URL, so only these pass. */
const SAFE_PARAMS = new Set(["sslmode", "pgbouncer", "connection_limit", "uselibpqcompat"]);
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

type Vars = Record<string, string | undefined>;

export type TestDbPlan =
  | { status: "unconfigured"; reason: string }
  | { status: "refused"; reason: string }
  | { status: "ready"; url: string; directUrl: string };

function parseUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/** The Supabase project a URL points at, from a pooler user name or a *.supabase.co host. */
export function supabaseRef(raw: string): string | null {
  const url = parseUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  const fromHost = /^(?:db\.)?([a-z0-9]+)\.supabase\.co$/.exec(host)?.[1];
  if (fromHost) return fromHost;
  if (!host.endsWith(".pooler.supabase.com")) return null;
  return /^postgres\.([a-z0-9]+)$/i.exec(decodeURIComponent(url.username))?.[1].toLowerCase() ?? null;
}

const location = (url: URL) => `${url.hostname}:${url.port || "5432"}${url.pathname}`.toLowerCase();

function checkUrl(raw: string, vars: Vars, appVars: Vars[]): string | null {
  const url = parseUrl(raw);
  if (!url || !/^postgres(ql)?:$/.test(url.protocol)) return "not a valid postgres:// URL";
  for (const key of url.searchParams.keys()) {
    if (!SAFE_PARAMS.has(key)) return `query parameter "${key}" is not allowed`;
  }

  const ref = supabaseRef(raw);
  for (const app of appVars) {
    for (const key of ["DATABASE_URL", "DIRECT_URL", "NEXT_PUBLIC_SUPABASE_URL"]) {
      const value = app[key];
      if (!value) continue;
      if (ref && supabaseRef(value) === ref) return `same Supabase project as the app's ${key}`;
      const other = parseUrl(value);
      // Supabase projects share pooler hosts, so there the project ref (above) is what identifies them.
      if (!ref && other && location(other) === location(url)) return `same database as the app's ${key}`;
    }
  }

  if (LOOPBACK.has(url.hostname)) {
    return /test/i.test(url.pathname) ? null : 'a local database name must contain "test"';
  }
  if (!ref) return "remote databases must be a dedicated Supabase test project; other remote hosts are refused";
  if (vars.TEST_DATABASE_PROJECT_REF !== ref) {
    return "TEST_DATABASE_PROJECT_REF must name the test project used in the URL";
  }
  return null;
}

export function evaluateTestDb(vars: Vars, appVars: Vars[]): TestDbPlan {
  const url = vars.TEST_DATABASE_URL;
  if (!url) return { status: "unconfigured", reason: `TEST_DATABASE_URL is not set in ${TEST_ENV_FILE}` };
  if (vars.TEST_DATABASE_CONFIRM !== "disposable") {
    return { status: "refused", reason: 'set TEST_DATABASE_CONFIRM="disposable" to confirm all its data may be deleted' };
  }
  const directUrl = vars.TEST_DATABASE_DIRECT_URL || url;
  for (const [name, value] of [["TEST_DATABASE_URL", url], ["TEST_DATABASE_DIRECT_URL", directUrl]]) {
    const problem = checkUrl(value, vars, appVars);
    if (problem) return { status: "refused", reason: `${name}: ${problem}` };
  }
  if (supabaseRef(url) !== supabaseRef(directUrl)) {
    return { status: "refused", reason: "the two test URLs point at different projects" };
  }
  return { status: "ready", url, directUrl };
}

function readEnvFile(root: string, name: string): Vars {
  const file = path.join(root, name);
  return existsSync(file) ? parse(readFileSync(file)) : {};
}

export function loadTestDbPlan(root = process.cwd()): TestDbPlan {
  return evaluateTestDb(
    readEnvFile(root, TEST_ENV_FILE),
    APP_ENV_FILES.map((name) => readEnvFile(root, name))
  );
}

/** Points the app code at the test database and cuts every other outside service. */
export function applyTestEnv(plan: Extract<TestDbPlan, { status: "ready" }>) {
  Object.assign(process.env, {
    DATABASE_URL: plan.url,
    DIRECT_URL: plan.directUrl,
    // lib/env.ts requires these; checkout never needs the real services. Port 9 is unused.
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:9",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
    SUPABASE_SECRET_KEY: "test-secret-key",
    ORDER_TOKEN_SECRET: "test-order-token-secret",
  });
  for (const key of ["DATABASE_CA_CERT", "RESEND_API_KEY", "EMAIL_FROM", "ORDER_NOTIFY_EMAIL", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"]) {
    delete process.env[key];
  }
}
