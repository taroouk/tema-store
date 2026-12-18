import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getProductsByBadge } from "@/lib/catalog";
import { Container } from "@/components/common/container";
import { Section } from "@/components/common/section";
import { ProductPanels } from "@/components/home/product-panels";
import { Watermark } from "@/components/common/watermark";
import { Features } from "@/components/home/features";

export async function NewArrivals() {
  const newArrivals = await getProductsByBadge("NEW", 8);

  return (
    <Section className="overflow-x-clip pt-4 pb-20">
      <Container>
        <Watermark word="New" className="-top-2 right-4" />
        {/* Header */}
        <div className="relative mb-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.3em] text-neutral-500">
              Just In
            </span>

            <h2 className="text-4xl font-semibold tracking-tight md:text-5xl">
              New Arrivals
            </h2>

            <p className="mt-3 max-w-lg text-neutral-600">
              Discover the latest pieces from Tema Label. Designed with premium
              materials and timeless silhouettes.
            </p>
          </div>

          <Link
            href="/new-in"
            className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] transition-all hover:gap-3"
          >
            View All
            <ArrowRight size={16} />
          </Link>
        </div>

        {/* Products */}
        <ProductPanels
          products={newArrivals
            .slice(0, 4)
            .map((p) => ({ ...p, images: p.images.slice(0, 1) }))}
        />

        {/* Features */}
        <div className="mt-16">
          <Features />
        </div>
      </Container>
    </Section>
  );
}
