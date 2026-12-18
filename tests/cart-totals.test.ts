import { describe, expect, it } from "vitest";

import { getCartTotals } from "@/lib/cart-totals";
import { DEFAULT_PRICING } from "@/lib/pricing";
import type { Product } from "@/types/product";

const product = (id: string, price: number): Product => ({
  id,
  slug: id,
  name: id,
  description: "",
  price,
  category: "men",
  images: [{ id: "a", src: "/a.png", alt: "" }],
  colors: [{ id: "black", name: "Black", value: "#000" }],
  sizes: ["M"],
  stock: 9,
});

describe("getCartTotals", () => {
  const catalog = [product("a", 500), product("b", 700)];

  it("leaves shipping out of the cart total (it depends on the governorate chosen at checkout)", () => {
    const t = getCartTotals([{ productId: "a", colorId: "black", size: "M", quantity: 2 }], catalog, DEFAULT_PRICING);
    expect(t).toMatchObject({ subtotal: 1000, shipping: 0, total: 1000, count: 2 });
  });
  it("ignores products that no longer exist", () => {
    const t = getCartTotals([{ productId: "gone", colorId: "x", size: "M", quantity: 1 }], catalog, DEFAULT_PRICING);
    expect(t).toMatchObject({ subtotal: 0, shipping: 0, total: 0, count: 0 });
  });
});
