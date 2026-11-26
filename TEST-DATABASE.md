# Integration test database

The 11 checkout tests in `tests/integration/checkout.int.test.ts` **create, change and delete rows**.
They must only ever run against a dedicated, disposable database. They are skipped until one is configured.

Status on 2026-11-25: **no test database exists. The setup below has not been run against a real Postgres.**

## What the tests touch

| Table | Access |
|---|---|
| `StoreSettings` | Read (row `id = 1`) |
| `Category` | Read (needs at least one row) |
| `Product` | Create, read, update (archive/restore), delete |
| `ProductVariant` | Create (nested), read, update stock; removed by cascade |
| `ProductImage` | Read |
| `Coupon` | Create, read, update `usedCount`, delete |
| `Customer` | Create, read, update, delete |
| `Order` | Create, read, delete. Consumes numbers from the order number sequence |
| `OrderItem` | Create (nested), read; removed by cascade |

Not touched: `AdminUser`, `AuditLog`, `Subscriber`, `ContactMessage`, `ContentPage`, `FaqItem`.
The schema must still be complete, because it comes from all migrations.

Cleanup deletes: orders and customers whose email starts with the run's `qa-int-<time>` tag, products whose
slug starts with it, **every coupon whose code starts with `QAINT`**, and customers matched by the two
generated test phone numbers (the second of these deletes only those with no email in one test, and any
with that phone in the other). An interrupted run can leave rows behind.

Next.js cache, `after()`, headers and the rate limiter are mocked, so order emails, Telegram alerts and
realtime broadcasts are not sent. No Supabase Auth, Storage or Realtime service is needed.

## Environment variables

Put these in `.env.test.local` (Git-ignored). Start from `.env.test.example`.

| Variable | Required | Purpose |
|---|---|---|
| `TEST_DATABASE_URL` | Yes | The test database. There is no fallback to `DATABASE_URL` |
| `TEST_DATABASE_CONFIRM` | Yes | Must be `disposable` |
| `TEST_DATABASE_PROJECT_REF` | Supabase only | The test project's ref, which must match the URL |
| `TEST_DATABASE_DIRECT_URL` | No | Separate migration URL; same project |

`RUN_INTEGRATION=1` is set by `npm run test:integration`. `DATABASE_POOL_MAX` is optional (default 5).
You do **not** need real values for the app's variables: the test replaces `DATABASE_URL`, `DIRECT_URL`,
the three Supabase variables and `ORDER_TOKEN_SECRET` with the test URL or dummy values, and removes the
email and Telegram variables.

## Seed data (`tests/integration/sql/seed.sql`)

| Requirement | Reason |
|---|---|
| At least one `Category` | The tests attach temporary products to the first one |
| `StoreSettings` row 1 (created by migrations) | Checkout settings |
| `storeName = 'TEMA TEST DATABASE'` | Safety marker, checked before any write or cleanup |
| `codEnabled = true` | Test orders use cash on delivery |
| `bundleEnabled = false` | **Defaults to on.** The two-piece order test expects no discount |
| Free shipping threshold 1500, shipping fee 80 | The totals test expects free shipping on 4000 |

No products, orders, customers or admins are needed. The tests create their own products and coupons.
Migrations also insert coupons `TEMA10` and `WELCOME15`; the tests don't use them.

Don't use `npm run db:seed`, `db:seed:content` or `db:seed:admins` for this: they use the app's env files.

## Setup

**Option A: local Postgres.** Create an empty database with `test` in its name.
**Option B: a second Supabase project** used only for tests. Never a branch of data you care about.

1. Copy `.env.test.example` to `.env.test.local` and fill it in.
2. Option A only: run `tests/integration/sql/plain-postgres-shim.sql` on the test database.
3. `npm run test:db:migrate` (uses `prisma.test.config.ts`).
4. Run `tests/integration/sql/seed.sql` on the test database.
5. `npm run test:integration`

For steps 2 and 4, use a SQL client connected to the **test** database. Check the connection first:
these two files are run by hand, outside the command guard. Each has its own stop condition.

**Never use `npm run db:migrate` or `db:migrate:dev` for the test database.** They use `prisma.config.ts`,
which loads the app's env files.

## Safety checks

`tests/integration/test-db.ts` (covered by `tests/integration-guard.test.ts`) refuses to continue when:

- the confirmation is missing;
- the URL is the same Supabase project or database as any `.env`, `.env.local` or `.env.production*` file;
- a remote database isn't a Supabase project named in `TEST_DATABASE_PROJECT_REF`;
- a local database name doesn't contain `test`;
- the URL has query parameters that could redirect the connection.

Then, after connecting, the test only reads `StoreSettings` until it finds the marker.

Limits: the guard can only recognise a live database listed in those local files. On a machine without
them, a live Supabase project that you name yourself would pass the offline checks, leaving the marker as
the protection. A local tunnel to a remote database can't be detected offline either. Never add the
marker to a live store.

## Other commands that use the app's database

These are **not** covered by the guard. Don't run them to "test" anything while `.env.local` is the live store.

| Command | Effect |
|---|---|
| `qa:all` | Includes `test:integration` and `qa:db` |
| `qa:db` | Connects with the app's database and Supabase keys |
| `qa:roles`, `qa:realtime` | Create and delete Supabase Auth users and `AdminUser` rows |
| `db:migrate`, `db:migrate:dev` | Change the schema |
| `db:seed`, `db:seed:content`, `db:seed:admins`, `db:clear-demo` | Write or delete data |
| `tsx scripts/reset-stock.ts --yes` | Overwrites stock for every variant |
| `npm run build`, `dev`, `start` | Connect to the database (storefront pages read it) |
