import { describe, expect, it } from "vitest";

import { DELIVERY_DESTINATIONS, governorateShippingFee } from "@/lib/egypt";
import { DESTINATION_AR, DESTINATION_AREAS } from "@/lib/egypt-areas";
import { couponDiscount, DEFAULT_PRICING, getShippingMethods, shippingFee } from "@/lib/pricing";

describe("shippingFee", () => {
  it("charges the regional fee for the governorate (rate card rounded up)", () => {
    const f = (g: string) => shippingFee(100, "standard", DEFAULT_PRICING, g);
    expect([f("Cairo"), f("Giza")]).toEqual([75, 75]);
    expect([f("Alexandria"), f("Beheira")]).toEqual([85, 85]);
    for (const g of ["Dakahlia", "Qalyubia", "Gharbia", "Kafr El Sheikh", "Monufia", "Sharqia", "Damietta", "Ismailia", "Port Said", "Suez"]) expect(f(g), g).toBe(85);
    for (const g of ["Faiyum", "Beni Suef", "Minya", "Asyut", "Sohag"]) expect(f(g), g).toBe(100);
    for (const g of ["Qena", "Luxor", "Aswan", "Red Sea", "Matrouh"]) expect(f(g), g).toBe(110);
    expect(f("North Coast")).toBe(120);
    for (const g of ["North Sinai", "South Sinai", "New Valley"]) expect(f(g), g).toBe(140);
  });
  it("has no free-shipping threshold", () => {
    expect(shippingFee(50_000, "standard", DEFAULT_PRICING, "Cairo")).toBe(75);
  });
  it("covers every destination in the checkout list and has areas for each", () => {
    for (const g of DELIVERY_DESTINATIONS) {
      expect(governorateShippingFee(g), g).not.toBeNull();
      expect(DESTINATION_AREAS[g]?.length, g).toBeGreaterThan(3);
      expect(DESTINATION_AR[g], g).toBeTruthy();
    }
  });
  it("falls back to the standard fee for an unknown governorate", () => {
    expect(shippingFee(100, "standard", DEFAULT_PRICING)).toBe(80);
    expect(shippingFee(100, "standard", DEFAULT_PRICING, "Atlantis")).toBe(80);
  });
  it("follows custom settings", () => {
    const s = { standardShippingFee: 50, freeShippingThreshold: 500 };
    expect(shippingFee(499, "standard", s)).toBe(50);
    expect(shippingFee(500, "standard", s)).toBe(50);
    expect(getShippingMethods(s).map((m) => m.price)).toEqual([50]);
  });
});

describe("couponDiscount", () => {
  it("applies a percentage and rounds", () => {
    expect(couponDiscount(598, { type: "PERCENT", value: 10 })).toBe(60);
  });
  it("applies a fixed amount", () => {
    expect(couponDiscount(598, { type: "FIXED", value: 100 })).toBe(100);
  });
  it("never exceeds the subtotal or goes negative", () => {
    expect(couponDiscount(50, { type: "FIXED", value: 100 })).toBe(50);
    expect(couponDiscount(0, { type: "PERCENT", value: 20 })).toBe(0);
  });
});

import { DEFAULT_PAYMENTS, enabledPaymentMethods } from "@/lib/pricing";

describe("enabledPaymentMethods", () => {
  it("offers only cash on delivery by default", () => {
    expect(enabledPaymentMethods(DEFAULT_PAYMENTS)).toEqual(["cod"]);
  });
  it("needs destination details before offering a transfer method", () => {
    const incomplete = { ...DEFAULT_PAYMENTS, instapay: { enabled: true, handle: "", accountName: "" } };
    expect(enabledPaymentMethods(incomplete)).toEqual(["cod"]);
    const ready = {
      ...DEFAULT_PAYMENTS,
      cod: false,
      instapay: { enabled: true, handle: "shop@instapay", accountName: "Shop" },
      wallet: { enabled: true, provider: "Vodafone Cash", number: "01000000000" },
    };
    expect(enabledPaymentMethods(ready)).toEqual(["instapay", "wallet"]);
  });
});

describe("pair offer (plain hoodies)", () => {
  const hoodie = (unitPrice: number, quantity: number) => ({ unitPrice, quantity, pairDiscount: 50 });
  const tee = (unitPrice: number, quantity: number) => ({ unitPrice, quantity, pairDiscount: null });
  const pct = { enabled: true, percent2: 5, percent3: 10, textEn: "", textAr: "" };

  it("takes 50 off every 2 pieces; the odd piece stays full price", async () => {
    const { cartDiscounts } = await import("@/lib/pricing");
    expect(cartDiscounts([hoodie(500, 1)], pct).total).toBe(0);
    expect(cartDiscounts([hoodie(500, 2)], pct).total).toBe(50); // 950
    expect(cartDiscounts([hoodie(500, 3)], pct).total).toBe(50); // 950 + 500
    expect(cartDiscounts([hoodie(500, 4)], pct).total).toBe(100);
  });

  it("pairs across different hoodies and sizes", async () => {
    const { cartDiscounts } = await import("@/lib/pricing");
    expect(cartDiscounts([hoodie(500, 1), hoodie(600, 1)], pct).pair).toBe(50);
  });

  it("keeps the % bundle for other products only", async () => {
    const { cartDiscounts } = await import("@/lib/pricing");
    const d = cartDiscounts([hoodie(500, 2), tee(100, 2)], pct);
    expect(d.pair).toBe(50);
    expect(d.percent).toBe(10); // 5% of 200
  });
});
