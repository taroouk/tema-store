/**
 * Verified database TLS against a LOCAL fake PostgreSQL server with throwaway certificates (made with
 * the `openssl` command). Uses the real `pg` client. No real database or Supabase certificate involved.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import tls from "node:tls";

import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { databaseTls } from "@/lib/database-tls";

const dir = mkdtempSync(path.join(tmpdir(), "tema-tls-"));
const file = (name: string) => path.join(dir, name);
const openssl = (...args: string[]) => execFileSync("openssl", args, { cwd: dir, stdio: "ignore" });

function makeCa(name: string) {
  writeFileSync(file(`${name}.cnf`), "[req]\ndistinguished_name=dn\nx509_extensions=v3\nprompt=no\n[dn]\nCN=" + name + "\n[v3]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\n");
  openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-config", `${name}.cnf`, "-keyout", `${name}.key`, "-out", `${name}.pem`);
  return readFileSync(file(`${name}.pem`), "utf8");
}
function makeServerCert(name: string, host: string) {
  writeFileSync(file(`${name}.ext`), `subjectAltName=DNS:${host}\n`);
  openssl("req", "-newkey", "rsa:2048", "-nodes", "-subj", `/CN=${host}`, "-keyout", `${name}.key`, "-out", `${name}.csr`);
  openssl("x509", "-req", "-in", `${name}.csr`, "-CA", "goodca.pem", "-CAkey", "goodca.key", "-CAcreateserial", "-days", "1", "-extfile", `${name}.ext`, "-out", `${name}.pem`);
  return { key: readFileSync(file(`${name}.key`)), cert: readFileSync(file(`${name}.pem`)) };
}

let goodCa: string, otherCa: string;
let rightHost: { key: Buffer; cert: Buffer }, wrongHost: typeof rightHost;
const servers: net.Server[] = [];

beforeAll(() => {
  goodCa = makeCa("goodca");
  otherCa = makeCa("otherca");
  rightHost = makeServerCert("right", "localhost");
  wrongHost = makeServerCert("wrong", "db.somewhere-else.test");
}, 60_000);
afterAll(() => {
  servers.forEach((s) => s.close());
  rmSync(dir, { recursive: true, force: true });
});

/** A server that speaks just enough PostgreSQL to see whether the client goes on to log in. */
async function fakeServer(cert: typeof rightHost | null) {
  const seen = { loginAttempted: false };
  const server = net.createServer((socket) => {
    socket.on("error", () => {});
    socket.once("data", () => {
      if (!cert) {
        socket.write("N"); // refuses TLS
        socket.once("data", () => (seen.loginAttempted = true));
        return;
      }
      socket.write("S");
      const secure = new tls.TLSSocket(socket, { isServer: true, ...cert });
      secure.on("error", () => {});
      secure.once("data", () => {
        seen.loginAttempted = true;
        secure.destroy();
      });
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { seen, url: `postgresql://u:p@localhost:${(server.address() as net.AddressInfo).port}/db` };
}

async function connectError(url: string, ca: string) {
  const client = new Client({ connectionString: url, ...databaseTls(url, ca), connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    return "connected";
  } catch (e) {
    return `${(e as { code?: string }).code ?? ""} ${(e as Error).message}`;
  } finally {
    await client.end().catch(() => {});
  }
}

describe("databaseTls", () => {
  const url = "postgresql://u:p@db.example.test:6543/postgres";
  const pem = "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----";

  it("changes nothing without DATABASE_CA_CERT", () => {
    expect(databaseTls(url, undefined)).toEqual({});
    expect(databaseTls(url, "  ")).toEqual({});
  });
  it("requires verification, and accepts a certificate stored with literal \\n", () => {
    expect(databaseTls(url, pem.replace(/\n/g, "\\n"))).toEqual({ ssl: { ca: pem, rejectUnauthorized: true } });
  });
  it("fails closed on a value that is not a certificate, or URL options that would override it", () => {
    expect(() => databaseTls(url, "/path/to/prod-ca.crt")).toThrow("PEM certificate");
    for (const p of ["sslmode=require", "sslmode=no-verify", "sslrootcert=x", "ssl=0", "uselibpqcompat=true"]) {
      expect(() => databaseTls(`${url}?${p}`, pem), p).toThrow("Remove");
    }
  });
});

describe("real pg client with that configuration", () => {
  it("verifies a certificate from the right CA for the right host, then logs in over TLS", async () => {
    const server = await fakeServer(rightHost);
    await connectError(server.url, goodCa); // the fake hangs up after the login message
    expect(server.seen.loginAttempted).toBe(true);
  });
  it("refuses another CA before sending any login", async () => {
    const server = await fakeServer(rightHost);
    expect(await connectError(server.url, otherCa)).toMatch(/UNABLE_TO_VERIFY|SELF_SIGNED|CERT_SIGNATURE|certificate/i);
    expect(server.seen.loginAttempted).toBe(false);
  });
  it("refuses a certificate for a different host before sending any login", async () => {
    const server = await fakeServer(wrongHost);
    expect(await connectError(server.url, goodCa)).toMatch(/ERR_TLS_CERT_ALTNAME_INVALID/);
    expect(server.seen.loginAttempted).toBe(false);
  });
  it("refuses a server that will not use TLS", async () => {
    const server = await fakeServer(null);
    expect(await connectError(server.url, goodCa)).toMatch(/does not support SSL/);
    expect(server.seen.loginAttempted).toBe(false);
  });
});
