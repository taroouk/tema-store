/**
 * Opens every size and sets every variant's stock to 100.
 *
 *   npx tsx scripts/reset-stock.ts          # dry run + writes a backup JSON
 *   npx tsx scripts/reset-stock.ts --yes    # apply
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });

import { writeFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const apply = process.argv.includes("--yes");

async function main() {
  const rows = await prisma.productVariant.findMany({ select: { id: true, sku: true, stock: true, closed: true } });
  const backup = `../stock-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  writeFileSync(backup, JSON.stringify(rows, null, 2));
  const changing = rows.filter((r) => r.stock !== 100 || r.closed).length;
  console.log(`${rows.length} variants, ${changing} would change (${rows.filter((r) => r.closed).length} closed). Backup: ${backup}`);
  if (!apply) return console.log("Dry run. Re-run with --yes to apply.");
  const r = await prisma.productVariant.updateMany({ data: { stock: 100, closed: false } });
  console.log(`Updated ${r.count} variants.`);
}

main().finally(() => prisma.$disconnect());
