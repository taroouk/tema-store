import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Container } from "@/components/common/container";
import { Section } from "@/components/common/section";
import { Watermark } from "@/components/common/watermark";
import { ProductPanels } from "@/components/home/product-panels";
import { getProductsByBadge } from "@/lib/catalog";

export async function BestSellers() {
  const bestSellers = await getProductsByBadge("BEST SELLER", 8);

  return (
    <Section className="overflow-x-clip py-24">
      <Container>
        <Watermark word="Best" className="top-10 right-4" />
        {/* Header */}
        <div className="relative mb-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.3em] text-neutral-500">
              Customer Favorites
            </span>

            <h2
              className="text-4xl font-semibold tracking-tight md:text-5xl"
              style={{
                fontFamily: "var(--font-heading)",
              }}
            >
              Best Sellers
            </h2>

            <p className="mt-3 max-w-lg text-neutral-600">
              Our most loved essentials, chosen by the Tema Label community.
            </p>
          </div>

          <Link
            href="/men"
            className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] transition-all hover:gap-3"
          >
            View All
            <ArrowRight size={16} />
          </Link>
        </div>

        <ProductPanels
          products={bestSellers
            .slice(0, 4)
            .map((p) => ({ ...p, images: p.images.slice(0, 1) }))}
        />
      </Container>
    </Section>
  );
}
