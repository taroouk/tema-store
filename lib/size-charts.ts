/**
 * Official TEMA size charts, transcribed from the brand's chart images.
 * Values are reproduced exactly as printed: don't round, convert or "fix" them here
 * without an updated chart from TEMA. Weights are kg, all other measurements cm.
 */
import type { Product } from "@/types/product";

export type SizeChartId = "hoodies" | "sweatshirts" | "womenPants";
export type Lang = "en" | "ar";
type Text = Record<Lang, string>;

export interface SizeChart {
  id: SizeChartId;
  label: Text;
  audience: Text;
  /** The three measurement columns that follow size and weight (all in cm). */
  columns: [Text, Text, Text];
  /** [size, weight from, weight to, ...measurements in `columns` order] */
  rows: [string, string, string, string, string, string][];
}

const GARMENT_COLUMNS: SizeChart["columns"] = [
  { en: "Width", ar: "عرض التيشرت" },
  { en: "Length", ar: "طول التيشرت" },
  { en: "Sleeve length", ar: "طول الذراع" },
];

const UNISEX: Text = { en: "Men's / Women's", ar: "رجالي / حريمي" };

export const SIZE_CHARTS: SizeChart[] = [
  {
    id: "hoodies",
    label: { en: "Hoodies", ar: "الهوديز" },
    audience: UNISEX,
    columns: GARMENT_COLUMNS,
    rows: [
      ["S", "50", "60", "50", "69", "58"],
      ["M", "60", "70", "52", "70", "59"],
      ["L", "70", "80", "55", "72", "60"],
      ["XL", "80", "90", "58", "73", "60"],
      ["2XL", "90", "100", "60", "75", "62"],
      ["3XL", "100", "115", "63", "78", "64"],
      ["4XL", "115", "125", "65", "80", "65"],
      ["5XL", "125", "135", "70", "82", "65"],
    ],
  },
  {
    id: "sweatshirts",
    label: { en: "Hooded Sweatshirts", ar: "السويت شيرت بالكابيشو" },
    audience: UNISEX,
    columns: GARMENT_COLUMNS,
    // The source image also lists 6XL–8XL; TEMA asked for L–5XL only.
    rows: [
      ["L", "40", "50", "50", "67", "58"],
      ["XL", "50", "59", "52", "68", "59"],
      ["2XL", "60", "69", "55", "70", "60"],
      ["3XL", "70", "79", "58", "71", "60"],
      ["4XL", "80", "89", "60", "73", "62"],
      ["5XL", "90", "99", "63", "75", "64"],
    ],
  },
  {
    id: "womenPants",
    label: { en: "Women's Pants", ar: "البنطال الحريمي" },
    audience: { en: "Melton", ar: "ميلتون" },
    columns: [
      { en: "Pant length", ar: "طول الشروال" },
      { en: "Waist width", ar: "عرض الوسط" },
      { en: "Thigh width", ar: "عرض الفخذ" },
    ],
    // Waist ranges keep the printed order, including the rows that read high-to-low.
    rows: [
      ["S", "45", "55", "96", "38 - 36", "31"],
      ["M", "55", "65", "98", "47 - 42", "32"],
      ["L", "65", "75", "100", "40 - 44", "34"],
      ["XL", "75", "80", "102", "43 - 47", "35"],
      ["2XL", "80", "90", "103", "47 - 51", "36"],
      ["3XL", "90", "100", "104", "51 - 54", "37"],
      ["4XL", "100", "110", "105", "54 - 57", "38"],
      ["5XL", "110", "120", "105", "56 - 60", "39"],
    ],
  },
];

type ChartProduct = Pick<Product, "name" | "description" | "category">;

const matchText = (text: string, category: string): SizeChartId | null => {
  if (/\b(sweat)?pants\b/i.test(text)) return category === "women" ? "womenPants" : null;
  // The store's sweatshirts are the hooded zip-ups.
  if (/\bsweat[\s-]?shirts?\b/i.test(text)) return "sweatshirts";
  if (/\bhoodies?\b/i.test(text)) return "hoodies";
  return null;
};

/**
 * Which chart fits a product, or null (kids, socks, accessories…).
 * The product name wins; the description covers names like "Eagle Spirit".
 */
export function sizeChartFor(product: ChartProduct): SizeChartId | null {
  if (product.category === "kids") return null;
  return matchText(product.name, product.category) ?? matchText(product.description, product.category);
}
