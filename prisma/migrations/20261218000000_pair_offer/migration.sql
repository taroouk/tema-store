-- Price for 2XL-3XL (NULL = tiers unchanged) and the "2 pieces" offer discount (NULL = not an offer product).
ALTER TABLE "Product" ADD COLUMN "priceMid" DECIMAL(10,2);
ALTER TABLE "Product" ADD COLUMN "pairDiscount" DECIMAL(10,2);
