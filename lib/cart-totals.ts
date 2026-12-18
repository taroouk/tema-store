import { priceForSize } from "@/lib/size-price";
import type { Product } from "@/types/product";
import type { CartItem } from "@/stores/cart-store";

export interface CartTotals {
  items: (CartItem & {
    name: string;
    price: number;
    pairDiscount: number | null;
    image: string;
    colorName: string;
  })[];
  subtotal: number;
  /** Pair offer + quantity-% discounts (before any coupon). */
  bundle: number;
  shipping: number;
  total: number;
  count: number;
}

import { cartDiscounts, type PricingSettings } from "@/lib/pricing";

export function getCartTotals(items: CartItem[], allProducts: Product[], pricing: PricingSettings): CartTotals {
  const detailed = items
    .map((item) => {
      const product = allProducts.find((p) => p.id === item.productId);

      if (!product) return null;

      const colorName =
        product.colors.find((c) => c.id === item.colorId)?.name ??
        item.colorId;

      return {
        ...item,
        name: product.name,
        price: priceForSize(product, item.size),
        pairDiscount: product.pairDiscount ?? null,
        image: product.images[0]?.src ?? "",
        colorName,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const subtotal = detailed.reduce(
    (total, item) => total + item.price * item.quantity,
    0
  );

  const count = detailed.reduce((total, item) => total + item.quantity, 0);

  // Shipping depends on the destination governorate, which is only known at checkout.
  const shipping = 0;

  const bundle = cartDiscounts(
    detailed.map((i) => ({ unitPrice: i.price, quantity: i.quantity, pairDiscount: i.pairDiscount })),
    pricing.bundle
  ).total;

  return {
    items: detailed,
    subtotal,
    bundle,
    shipping,
    total: subtotal + shipping,
    count,
  };
}
