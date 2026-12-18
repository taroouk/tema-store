import { describe, expect, it } from "vitest";

import { isLargeSize, priceForSize, sortSizes } from "@/lib/size-price";

describe("size price tiers", () => {
  const p = { price: 500, priceLarge: 600 };

  it("S to 2XL share one price, 3XL to 5XL share the other", () => {
    for (const s of ["S", "M", "L", "XL", "2XL", "XXL"]) expect(priceForSize(p, s)).toBe(500);
    for (const s of ["3XL", "4XL", "5XL", "3xl", "XXXL"]) expect(priceForSize(p, s)).toBe(600);
  });

  it("falls back to the base price when no large price is set", () => {
    expect(priceForSize({ price: 500 }, "5XL")).toBe(500);
    expect(priceForSize({ price: 500, priceLarge: null }, "4XL")).toBe(500);
  });

  it("detects large sizes only", () => {
    expect(isLargeSize("XL")).toBe(false);
    expect(isLargeSize("2XL")).toBe(false);
    expect(isLargeSize("ONE SIZE")).toBe(false);
    expect(isLargeSize("3 XL")).toBe(true);
  });

  it("sorts S to 5XL", () => {
    expect(sortSizes(["5XL", "S", "3XL", "XL", "M", "2XL", "4XL", "L"])).toEqual(["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"]);
  });

  it("kids age ranges have three prices", () => {
    const k = { price: 300, priceKids7: 400, priceKids10: 500 };
    expect(priceForSize(k, "2-6Y")).toBe(300);
    expect(priceForSize(k, "7-9Y")).toBe(400);
    expect(priceForSize(k, "10-14Y")).toBe(500);
    expect(priceForSize({ price: 300 }, "10-14Y")).toBe(300);
    expect(priceForSize({ price: 500, priceLarge: 600 }, "2XL")).toBe(500);
  });

  it("sorts kids ages youngest to oldest", () => {
    expect(sortSizes(["10-14Y", "2-6Y", "7-9Y"])).toEqual(["2-6Y", "7-9Y", "10-14Y"]);
  });
});

describe("priceForSize with a 2XL–3XL tier", () => {
  const hoodie = { price: 500, priceMid: 550, priceLarge: 600 };
  it("maps S–XL, 2XL–3XL and 4XL+ to the three prices", async () => {
    const { priceForSize } = await import("@/lib/size-price");
    expect(["S", "M", "L", "XL"].map((s) => priceForSize(hoodie, s))).toEqual([500, 500, 500, 500]);
    expect(["2XL", "XXL", "3XL"].map((s) => priceForSize(hoodie, s))).toEqual([550, 550, 550]);
    expect(["4XL", "5XL", "6XL"].map((s) => priceForSize(hoodie, s))).toEqual([600, 600, 600]);
  });
});
