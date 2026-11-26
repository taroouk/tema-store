-- Seed for the dedicated TEST database. Run AFTER the migrations. Never run it on the live store.
-- It stops if the database already holds any products, orders or customers.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Product") OR EXISTS (SELECT 1 FROM "Order") OR EXISTS (SELECT 1 FROM "Customer") THEN
    RAISE EXCEPTION 'This database is not empty, so it does not look like a fresh test database. Nothing was changed.';
  END IF;

  -- The tests need at least one category to attach their temporary products to.
  INSERT INTO "Category" ("id", "updatedAt", "name", "slug")
  VALUES (gen_random_uuid(), CURRENT_TIMESTAMP, 'QA Test Category', 'qa-test-category')
  ON CONFLICT ("slug") DO NOTHING;

  -- The row is created by the migrations. storeName is the safety marker the tests look for.
  -- The bundle discount is on by default and would break the expected order totals.
  UPDATE "StoreSettings" SET
    "storeName" = 'TEMA TEST DATABASE',
    "codEnabled" = true,
    "bundleEnabled" = false,
    "standardShippingFee" = 80,
    "freeShippingThreshold" = 1500,
    "updatedAt" = CURRENT_TIMESTAMP
  WHERE "id" = 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'StoreSettings row 1 is missing. Run the migrations first.'; END IF;
END
$$;
