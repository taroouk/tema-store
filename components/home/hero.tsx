import { getProducts } from "@/lib/catalog";
import { HeroShowcase } from "@/components/home/hero-showcase";
import { HeroSlideshow } from "@/components/home/hero-slideshow";
import type { Product } from "@/types/product";

const MAX_SLIDES = 5;

/**
 * Home hero. Shows an interactive "pick a product, the whole page changes colour" showcase built from
 * the store's own products. If the catalog can't be read or has too few products, falls back to the
 * original photo slideshow so the home page never ends up empty.
 */
export async function Hero() {
  let picked: Product[] = [];
  try {
    const all = (await getProducts()).filter(
      (p) => p.images.length > 0 && p.colors.length > 0,
    );
    picked = [
      ...all.filter((p) => p.featured),
      ...all.filter((p) => !p.featured),
    ].slice(0, MAX_SLIDES);
  } catch {
    picked = [];
  }
  if (picked.length < 2) return <HeroSlideshow />;

  // Only ship what the client needs (keeps the page payload small).
  const slim = picked.map((p) => ({ ...p, images: p.images.slice(0, 4) }));
  return <HeroShowcase products={slim} />;
}
