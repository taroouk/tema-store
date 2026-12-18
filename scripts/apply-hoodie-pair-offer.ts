/**
 * Applies the "plain hoodie, 2 pieces" offer to the plain women's and men's hoodies:
 * S–XL 500 · 2XL–3XL 550 · 4XL+ 600, EGP 50 off every 2 pieces, old price 650 shown struck through.
 * Needs the 20261218000000_pair_offer migration applied first.
 *
 *   npx tsx scripts/apply-hoodie-pair-offer.ts          # dry run: shows what would change
 *   npx tsx scripts/apply-hoodie-pair-offer.ts --yes    # actually do it
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
config({ quiet: true });

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const apply = process.argv.includes("--yes");

const COLORS = ["olive-aura", "midnight-navy", "pink-blossom", "royal-purple", "urban-gray", "sand-beige", "crimson-red", "burgundy", "mocha-brown", "cloud-white", "sky-blue", "midnight-black", "petrol-wave"];
// Slugs are not suffixed consistently in the catalog, so they are listed as they really are.
const WOMEN = ["petrol-wave-hoodie", "midnight-navy-hoodie-women", "olive-aura-hoodie-women", "pink-blossom-hoodie", "royal-purple-hoodie", "urban-gray-hoodie", "sand-beige-hoodie", "crimson-red-hoodie", "burgundy-hoodie", "mocha-brown-hoodie", "cloud-white-hoodie", "sky-blue-hoodie", "midnight-black-hoodie"];
const MEN = [...COLORS.map((c) => `${c}-hoodie-men`), "mint-green-hoodie"].filter((s) => s !== "mint-green-hoodie-men");
const ALL = [...WOMEN, ...MEN];

async function main() {
  const rows = await prisma.product.findMany({ where: { slug: { in: ALL }, deletedAt: null }, select: { slug: true, name: true, price: true, priceLarge: true } });
  const missing = ALL.filter((s) => !rows.some((r) => r.slug === s));
  console.log(`${rows.length} of ${ALL.length} products found. Missing: ${missing.join(", ") || "-"}`);
  for (const r of rows) console.log(`  ${r.name}: ${Number(r.price)}/${r.priceLarge ? Number(r.priceLarge) : "-"} -> 500/550/600 (was struck 650)`);
  if (!apply) return console.log("\nDry run. Re-run with  --yes  to apply.");
  const res = await prisma.product.updateMany({
    where: { slug: { in: ALL }, deletedAt: null },
    data: { price: 500, priceMid: 550, priceLarge: 600, compareAtPrice: 650, pairDiscount: 50 },
  });
  console.log(`\nUpdated ${res.count} products. The store refreshes within 5 minutes.`);
}
main().finally(() => prisma.$disconnect());
