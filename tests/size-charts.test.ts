import { describe, expect, it } from "vitest";

import { SIZE_CHARTS, sizeChartFor } from "@/lib/size-charts";

const sizes = (id: string) => SIZE_CHARTS.find((c) => c.id === id)!.rows.map((r) => r[0]);

describe("size charts", () => {
  it("has exactly the three categories", () => {
    expect(SIZE_CHARTS.map((c) => c.id)).toEqual(["hoodies", "sweatshirts", "womenPants"]);
  });

  it("lists the right sizes (sweatshirts stop at L–5XL)", () => {
    const all = ["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL"];
    expect(sizes("hoodies")).toEqual(all);
    expect(sizes("sweatshirts")).toEqual(all.slice(2));
    expect(sizes("womenPants")).toEqual(all);
  });

  const pick = (name: string, description: string, category: string) =>
    sizeChartFor({ name, description, category });

  it("opens the chart that matches the product", () => {
    expect(pick("Burgundy Hoodie . Men", "Hoodie", "men")).toBe("hoodies");
    expect(pick("Eagle Spirit", "Hoodie", "men")).toBe("hoodies");
    expect(pick("Sky Blue Zip-Up Sweatshirt", "Zip-Up Sweatshir", "women")).toBe("sweatshirts");
    expect(pick("Midnight Wide-Leg Pants", "Pants", "women")).toBe("womenPants");
    expect(pick("Mocha Wide-Leg Pants", "Sweatpants", "women")).toBe("womenPants");
  });

  it("shows no chart for kids, socks or men's pants", () => {
    expect(pick("Plum Hoodie . Kids", "Hoodie", "kids")).toBeNull();
    expect(pick("Olive Bear", "Ankle", "socks")).toBeNull();
    expect(pick("Cargo Pants", "Pants", "men")).toBeNull();
  });
});
