export type ProductBadge =
  | "NEW"
  | "BEST SELLER"
  | "LIMITED"
  | "SOLD OUT";

export interface ProductImage {
  id: string;
  src: string;
  alt: string;
}

export interface ProductColor {
  id: string;
  name: string;
  value: string;
}

export interface VariantStock {
  colorId: string;
  size: string;
  stock: number;
  /** Closed in the daily size sheet: shown with an X, can't be ordered. */
  closed?: boolean;
}

export interface Product {
  id: string;

  slug: string;

  name: string;

  description: string;

  price: number;

  /** Price for 3XL–5XL when it differs from `price`. */
  priceLarge?: number;

  /** Price for 2XL–3XL (4XL and up then use `priceLarge`). */
  priceMid?: number;

  /** EGP off for every 2 pieces of offer products in the cart (set = this is an offer product). */
  pairDiscount?: number;

  /** Kids: price for ages 7–9 (2–6 uses `price`). */
  priceKids7?: number;

  /** Kids: price for ages 10–14. */
  priceKids10?: number;

  compareAtPrice?: number;

  /** Category slug (from Admin → Categories). */
  category: string;

  categoryName?: string;

  images: ProductImage[];

  colors: ProductColor[];

  sizes: string[];

  stock: number;

  /** Per color/size availability (omitted for static catalog data). */
  variants?: VariantStock[];

  material?: string;
  careInstructions?: string;
  metaTitle?: string;
  metaDescription?: string;
  sku?: string;

  /** ISO timestamp of the last edit (used for the sitemap). */
  updatedAt?: string;

  featured?: boolean;

  badge?: ProductBadge;
}