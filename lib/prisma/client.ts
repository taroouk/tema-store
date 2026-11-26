import "@/lib/env";
import { databaseTls } from "@/lib/database-tls";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    // Certificate-verified TLS once DATABASE_CA_CERT is set; see lib/database-tls.ts.
    ...databaseTls(process.env.DATABASE_URL, process.env.DATABASE_CA_CERT),
    // Keep each instance small: Supabase's pooler multiplexes, serverless adds instances.
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    // pg waits forever by default: fail instead of hanging pages when the database is unreachable.
    // Matches the checkout transaction's maxWait, so queued orders are not cut off any sooner.
    connectionTimeoutMillis: 15_000,
  });
  // Prisma's defaults (2 s to start, 5 s to finish) are short for transactions over a remote pooler,
  // and admin changes now save their audit entry in one. These match checkout's limits.
  return new PrismaClient({ adapter, transactionOptions: { maxWait: 15_000, timeout: 20_000 } });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
