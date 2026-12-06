"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { PageHero } from "@/components/common/page-hero";

import { Container } from "@/components/common/container";
import { ProductCard } from "@/components/product/product-card";
import { useCatalog } from "@/components/catalog/catalog-provider";
import { useWishlistStore } from "@/stores/wishlist-store";

export default function WishlistPage() {
  const allProducts = useCatalog();
  const items = useWishlistStore((state) => state.items);
  const remove = useWishlistStore((state) => state.remove);
  const clear = useWishlistStore((state) => state.clear);

  const products = allProducts.filter((product) => items.includes(product.id));

  return (
    <Container>
      <section className="py-16">
        <PageHero
          eyebrow="Saved Items"
          title="Wishlist"
          color="#cc5a85"
          className="mb-12"
          aside={
            products.length > 0 ? (
              <button
                type="button"
                onClick={clear}
                className="rounded-full bg-white/90 px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.18em] transition hover:bg-white"
                style={{ color: "#111" }}
              >
                Clear Wishlist
              </button>
            ) : null
          }
        />

        {products.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-neutral-300 px-8 py-24 text-center">
            <h2
              className="text-4xl"
              style={{ fontFamily: "var(--font-heading)" }}
            >
              Your wishlist is empty.
            </h2>

            <p className="mt-5 max-w-md leading-8 text-neutral-500">
              Tap the heart on any product to save it here for later.
            </p>

            <Link
              href="/men"
              className="mt-10 rounded-full bg-foreground px-8 py-4 text-sm font-semibold uppercase tracking-[0.18em] text-background transition hover:bg-neutral-800"
            >
              Continue Shopping
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-5 lg:grid-cols-4 lg:gap-8">
            {products.map((product) => (
              <div key={product.id} className="group relative">
                <ProductCard product={product} />

                <button
                  type="button"
                  onClick={() => remove(product.id)}
                  aria-label="Remove from wishlist"
                  className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-surface shadow-md transition hover:bg-neutral-100"
                >
                  <X size={18} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </Container>
  );
}
