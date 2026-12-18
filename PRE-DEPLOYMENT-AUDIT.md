# Pre-deployment audit (2026-11-25)

Code: `main` at `761db2e` (2 commits ahead of `origin/main`), Next.js 16.4.6, plus **uncommitted** lint fixes,
dependency fixes and test setup. Last updated 2026-11-25: dependency fixes applied locally.
Method: source reading, local lint/typecheck/tests, `npm audit`, package registry and GitHub advisory lookups.
Section 6 records a later isolated production build and runtime check with mocked data.

**Latest update (2026-11-25): section 11** (H4–H7, database TLS and medium findings) **and section 12** (every
remaining issue). Where they differ from earlier sections, they are newer.
**The project is NOT shown to be production-ready.** All new evidence comes from mocks and local checks, and no
production build has been run since the order, payment and later changes.

## Summary

| # | Item | Blocks deployment? | Priority |
|---|---|---|---|
| 0 | CI gate | Its lint, typecheck, test and audit commands pass locally with the uncommitted fixes. Workflow not run | Pending commit |
| 1 | 3 lint errors | **Fixed locally (uncommitted)** | Done, pending commit |
| 2 | 10 dependency findings (3 high) | **Fixed locally (uncommitted): audit shows 0.** Isolated mocked build passed | Real-database test still open |
| 3 | Meta Pixel blocked by CSP (hosts traced to the Pixel's Meta config) | No; tracking may be incomplete | Medium to high if you run ads |
| 4 | Missing pages returned 200 | **Fixed locally (uncommitted)** | Retest on hosting |
| 7 | Database health check and outage handling (section 7) | **Fixed locally (uncommitted)** | Retest with a test database |
| 8 | Order stock and payment races (H1–H3 and payment state) | **Fixed locally (uncommitted). Concurrency not proven on PostgreSQL** | High |
| 9 | App does not request TLS for database connections (local settings) | **Still open until configured.** Opt-in verified TLS added (section 11) | **High** |
| 11 | H4–H7 and medium findings | Fixed locally with mocked tests; limits in sections 11–12 | Verify before deploy |
| 5 | Size chart inconsistencies | No technical block | **High: confirm before customers see it** |

Not covered: the 11 database integration tests (skipped), checkout submission, adding to the bag, signed-in
admin actions, load testing and a general security review.

## 0. CI gate

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests: `npm ci`, `prisma generate`,
typecheck, lint, tests, then `npm audit --omit=dev --audit-level=high`. With the uncommitted fixes, local lint,
typecheck, default tests and that exact audit command pass. The workflow itself has not run (it needs a push),
and these checks ran on macOS with Node 24, not on its Linux/Node 22 runner. A scratch `npm ci` with npm
10.9.11 accepted the lockfile. Code pushed without these fixes would fail CI. I did not check Vercel's settings:
a connected project may deploy on push regardless of CI.

## 1. Lint errors: fixed (uncommitted)

All 3 are fixed. `npm run lint` and `npm run typecheck` pass; 58 default tests pass and the 11 database tests
are skipped. No `eslint-disable` comment or ESLint config change was added.

| Was | Rule | Fix |
|---|---|---|
| `app/admin/(panel)/products/product-form.tsx:98` | `react-hooks/set-state-in-effect` | The socks size is now set by adjusting state during render when `socks` changes |
| `app/checkout/page.tsx:63`, `:64` | `react-hooks/purity` | The 30-minute `InitiateCheckout` check moved unchanged into a function outside the component |

Temporary offline tests with mocked services matched old and new behaviour: selected sizes in the product form,
and checkout event counts. A real product save and a real checkout were not tested.

## 2. Dependency vulnerabilities

**Status: both fixes are applied locally and uncommitted. `npm audit` now reports 0 vulnerabilities.**
Before: 3 high, 7 moderate, 0 critical, from two advisories. 2a and 2b record the findings as they were.

### 2a. The 3 high findings (one root cause)

Advisory: [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw) (CVE-2026-121707),
published 2026-11-19. `effect`'s `Schema.TemplateLiteral` can block the process for seconds on crafted input
(denial of service). Affected: `effect <= 3.22.0`. Patched: `3.22.1`.

| Package | Before | Affected range (npm) | Patched version | Why flagged | Action |
|---|---|---|---|---|---|
| `effect` | 3.20.0 | `<=3.22.0` | 3.22.1; newest 3.x is 3.22.5 | The vulnerable code | Override to 3.22.5 |
| `@prisma/config` | 7.10.1 | `>=6.13.0-dev.1` | **No patched stable release** | Pins `effect` to exactly `3.20.0` | Keep at 7.10.1 |
| `prisma` | 7.10.1 (declared `^7.10.1`) | `>=6.13.0-dev.1` | **No patched stable release** | Depends on `@prisma/config@7.10.1` | Keep at 7.10.1 |

- Chain: `prisma` → `@prisma/config` → `effect`. `@prisma/client` also lists `prisma` as a peer. `prisma` is in
  `dependencies`, so the production-only audit includes all three.
- Checked stable `@prisma/config` 7.9.0 to 7.10.1: all pin `effect@3.20.0`. 7.10.1 is its newest stable release.
- **Don't run `npm install prisma@latest`:** on this date `prisma`'s `latest` tag was `8.0.0-rc.35`, a major
  release candidate. I did not check whether Prisma 8 fixes this.
- npm's suggested fix, Prisma 6.12.0, is a major downgrade. Don't use `npm audit fix --force`.
- **Exposure looks low:** I found no `TemplateLiteral` use in `@prisma/config`'s built code and no direct
  `effect` import in `app`, `lib` or `components`. This is a text search, not proof or exploit testing.

**Applied change** in `package.json`:

```json
"overrides": { "effect": "3.22.5" }
```

It stays on major version 3, but forces a version Prisma does not pin or, as far as I checked, declare support
for. Treat it as a tested workaround, not a Prisma-supported fix. Remove it once a stable Prisma release
depends on a patched `effect`. The minimum patched version, 3.22.1, was not trialled. 3.22.5 was published on
2026-11-19.

### 2b. The 7 moderate findings (lint tooling, development only)

Advisory: [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) (CVE-2026-118764):
`minimatch` denial of service from crafted glob patterns. Affected: `>=7.0.0 <11.0.1`. Patched: `11.0.1`.

| Package | Before | Affected range (npm) | Fixed in | Action |
|---|---|---|---|---|
| `minimatch` (under `typescript-estree`) | 10.2.5 | `7.0.0 - 11.0.0` | 11.0.1 (trial: 11.0.9) | Comes with the update below |
| `typescript-eslint` | 8.63.0 | `<=8.72.2` | 8.73.0 | Update within `^8.56.0` (from `eslint-config-next`) |
| `@typescript-eslint/typescript-estree` | 8.63.0 | `6.16.0 - 8.72.2` | 8.73.0 (first to require `minimatch ^11.0.1`) | Same update |
| `@typescript-eslint/parser` | 8.63.0 | `6.16.0 - 8.72.2` | 8.73.0 | Same update |
| `@typescript-eslint/eslint-plugin` | 8.63.0 | `6.16.0 - 8.72.2` | 8.73.0 | Same update |
| `@typescript-eslint/type-utils` | 8.63.0 | `6.16.0 - 8.72.2` | 8.73.0 | Same update |
| `@typescript-eslint/utils` | 8.63.0 | `6.16.0 - 8.72.2` | 8.73.0 | Same update |

- Applied with `npm update typescript-eslint --package-lock-only`. No `package.json` change was needed for this part.
- `minimatch` goes up a major version (10 → 11) as an indirect dependency, because `typescript-estree` itself
  moved to it. No direct dependency changes major version. Version 11 needs Node 20 or 22+; the project
  requires 22+. The separate `minimatch@3.1.5` used by ESLint and its plugins is outside the affected range.
- The latest `typescript-eslint` (8.74.0) supports the installed ESLint 9.39.4 and TypeScript 5.9.3. It was
  published on 2026-11-23 and is the version installed. 8.73.0 (2026-11-16) was not tested.

### 2c. What changed and how it was checked

Installed: `effect` 3.20.0 → 3.22.5; `typescript-eslint` and its nine `@typescript-eslint/*` packages
8.63.0 → 8.74.0; nested `minimatch` 10.2.5 → 11.0.9; new `@isaacs/nonrecursive-glob-match` 1.1.0 (development
only, required by `minimatch` 11.0.9). Next.js 16.4.6, Prisma 7.10.1, ESLint 9.39.4 and TypeScript 5.9.3 are
unchanged. `typescript-estree` 8.74.0 also declares a new **optional** peer, `@typescript/native`.

The lockfile has 14 changed entries. npm's raw result had more, which were reverted:

- `ignore` (7.0.5), nested `semver` (7.8.5) and nested `brace-expansion` (5.0.12) stay: they satisfy the new ranges.
- Six `@tailwindcss/oxide-wasm32-wasi/...` records were removed. A control run showed npm 11.19.0 adds them even
  with no dependency change. They describe packages bundled inside that optional Tailwind package. The previous
  lockfile didn't have them, and clean installs passed without them on npm 11.19.0 (project) and npm 10.9.11
  (scratch copy). A later `npm install` with npm 11 may add them again.

| Check | Result |
|---|---|
| Clean `npm ci` (package files unchanged) | Passed |
| `npm audit` and the CI audit command | 0 vulnerabilities, exit 0 |
| `npm ls --all` | Passed; `effect` shown as overridden |
| `prisma validate`, `prisma generate` | Passed |
| Prisma before/after comparison (8 sections, including bad configs) | Identical output and exit codes; same checksum for generated client files (native binaries excluded) |
| Typecheck, lint | Passed; a deliberately bad snippet was still flagged |
| Default tests | 58 passed, 11 skipped |

**Update:** a production build and run later passed with mocked data (section 6). **Still not tested:** Prisma
migration commands, Studio, anything against a database, Linux, or the hosting platform. Effect's release notes between 3.20.0 and 3.22.5 were not reviewed.
The override is not something Prisma declares support for. Before deploying, build on a preview setup that
uses a test database, and run `test:db:migrate` once a test database exists. Remove the override when
a stable Prisma release depends on a patched `effect`. Results reflect the registry on 2026-11-25.

## 3. Meta Pixel and Content Security Policy

The CSP in `next.config.ts` applies in production only, so `npm run dev` doesn't reproduce this. The upgrade
didn't change the policy. Seen in the console of a local 16.4.6 production build:

| Blocked request | Directive |
|---|---|
| `https://www.facebook.com/tr/` form submission | `form-action 'self'` |
| Frame from `https://www.facebook.com/` | no `frame-src`, falls back to `default-src 'self'` |
| `https://mpc-prod-21-1053047382554.us-central1.run.app/events` | `connect-src` |
| `https://e5-cce25cf3b4a5476fbb3aaa2312efbe1a.ecs.us-east-2.on.aws/events` | `connect-src` |

- `img-src` and `connect-src` already allow Facebook domains, so some events may still arrive. **Delivery was
  not verified.** Check Meta Events Manager (Test Events).
- **Traced:** neither of the last two hosts appears in the project source. Meta's public config for Pixel
  `1541564484671632` (`connect.facebook.net/signals/config/<id>`, read as text on 2026-11-25) loads the
  `openbridge3` plugin with one `openbridge` endpoint: the `run.app` host is `endpoint` and the `on.aws` host
  is `fallbackDomain`. It has `alwaysRetry: true`, `enrichmentDisabled: true`, a blocklist of page-lifecycle,
  button-click and microdata events, and no blocked websites. So the requests come from the Pixel's
  configuration on Meta's side. This matches an OpenBridge / Conversions API Gateway setup.
- **Still unknown: who set it up, who runs those servers and what they keep.** Check the Pixel's gateway /
  Conversions API settings in Events Manager, and ask whoever manages ads (agency or partner app).
  - If you recognise and want it: add exactly these two origins to `connect-src`:
    `https://mpc-prod-21-1053047382554.us-central1.run.app` and
    `https://e5-cce25cf3b4a5476fbb3aaa2312efbe1a.ecs.us-east-2.on.aws`. They can change if the gateway is rebuilt.
  - If you don't: remove it in Events Manager and keep the CSP as it is.
  - Don't use wildcards such as `*.run.app` or `*.on.aws`; anyone can host there.
- If Meta's fallbacks are needed, the narrow change is `form-action 'self' https://www.facebook.com` and
  `frame-src https://www.facebook.com`. Test it on a preview deployment.
- No CSP change was made. The isolated build used a fake Pixel ID, so it did not reproduce these requests.
- The Pixel ID defaults to the store's real Pixel (`lib/meta-pixel.ts`), so local and preview visits can send
  real events. Earlier local testing may have done so. Consider loading it only on the live site.
- Consent and privacy requirements for tracking were not reviewed.

## 4. Missing pages returned HTTP 200: fixed (uncommitted)

**Cause:** `loading.tsx` started streaming before the page called `notFound()`, fixing the status at `200`.

**Fix:** `app/(shop)/[category]/layout.tsx` and `app/products/[slug]/layout.tsx` check that the item exists and call
`notFound()`. A layout renders before the `loading.tsx` in its own folder starts streaming. The pages keep their
own `notFound()` checks. The shared `app/(shop)/loading.tsx` wrapped the category layout from above, so it was
replaced by one `loading.tsx` each for `[category]`, `men`, `women`, `accessories` and `new-in`, all using the
same `LoadingScreen`. A new folder added under `(shop)` needs its own `loading.tsx` to get the animation.
Unknown products also now get a "Not found" title and `noindex` metadata. No `proxy.ts` change.

| URL (isolated mocked production build, browser and Googlebot agents) | Before | After |
|---|---|---|
| `/nope-404`, `/products/nope-404` | 200, `noindex` | **404**, `noindex`, "Page not found" title |
| `/a/b/c` | 404 | 404 |
| `/`, `/men`, `/women`, `/new-in`, `/accessories`, `/kids`, two products | 200, no `noindex` | 200, no `noindex` |

Loading animation, checked by slowing pages in the copy: valid category and product pages sent the loading HTML
first (status 200) and finished about 2.5 s later; missing ones sent no loading HTML. In the browser, the
animation appeared during in-app navigation to men, a product and women. During an outage a missing URL returns
500, not 404.

## 5. Size Guide measurements

All values in `lib/size-charts.ts` are as supplied. **Nothing was corrected.** TEMA needs to confirm these,
ideally by measuring garments.

**5a. Women's pants waist width (cm)**

| Size | S | M | L | XL | 2XL | 3XL | 4XL | 5XL |
|---|---|---|---|---|---|---|---|---|
| As shown | 38 - 36 | 47 - 42 | 40 - 44 | 43 - 47 | 47 - 51 | 51 - 54 | 54 - 57 | 56 - 60 |

- S and M read high-to-low; the others read low-to-high. The final digit of S's "36" is smudged in the image.
- Even with M reordered to 42–47, it starts and ends above L (40–44) and covers much of XL (43–47).
- L and XL overlap, as do 4XL and 5XL. Small overlaps may be intentional.

The original chart images also show possible editing or rendering faults: the zoomed S waist "36" has a pale
patch over its last digit, and the sweatshirt chart's Arabic headings are garbled (for example "كاييشوه" and
"التنشيرت"). The website's Arabic headings are typed correctly. This doesn't show that any number is wrong, but
check the digits against TEMA's original measurement sheet, not only these images.

**5b. Sweatshirt sizes S and M are missing.** The chart is L–5XL as instructed, but the sweatshirts in the
catalog data checked earlier are sold in S–5XL. Customers choosing S or M have no measurements, and the guide
doesn't say why. Decide: supply real values, stop selling those sizes, or add a note. (The source image also
listed 6XL–8XL, left out as instructed.)

**5c. The sweatshirt rows may be labelled two sizes off.** Sweatshirt L to 5XL have **exactly the same width
and sleeve values as hoodie S to 3XL**:

| Sweatshirt / hoodie label | L / S | XL / M | 2XL / L | 3XL / XL | 4XL / 2XL | 5XL / 3XL |
|---|---|---|---|---|---|---|
| Width (both) | 50 | 52 | 55 | 58 | 60 | 63 |
| Sleeve (both) | 58 | 59 | 60 | 60 | 62 | 64 |
| Length: sweatshirt / hoodie | 67 / 69 | 68 / 70 | 70 / 72 | 71 / 73 | 73 / 75 | 75 / 78 |
| Weight kg: sweatshirt / hoodie | 40–50 / 50–60 | 50–59 / 60–70 | 60–69 / 70–80 | 70–79 / 80–90 | 80–89 / 90–100 | 90–99 / 100–115 |

This may be a deliberate sizing scheme or a labelling mistake. If wrong, customers could order the wrong size.

**5d. Smaller points to confirm**

- Weight boundaries: hoodie and pants ranges share endpoints (for example 60 kg fits both S and M hoodies);
  sweatshirt ranges mostly don't (…50, 50–59, 60–69…), and 50 appears in both L and XL.
- No sweatshirt row covers weights above 99 kg; the hoodie chart goes to 135 kg and pants to 120 kg.
- The pants chart is labelled Melton women's pants. Confirm it fits the store's "Wide-Leg Pants/Sweatpants".
- The Arabic garment headings say "التيشرت" (T-shirt), following the source images.

## 6. Isolated production build validation (2026-11-25)

### Isolation
- A copy of the source in a temporary folder, with no `.env` or admin credential files, since deleted.
- Build and server ran with a cleared environment and placeholder values, in a macOS sandbox that blocked
  reading the project folder and all network access except this computer.
- A logging proxy allowed only Google Fonts. All logged proxy attempts in the final builds: 2 to
  `fonts.googleapis.com`, 12 to `fonts.gstatic.com`.
- **One incident during setup:** the first sandbox rules didn't block the network. A self-test then opened a bare
  TCP connection to the Supabase pooler host (port 6543) and closed it on connect. No login, credentials or
  query were sent. The rules were fixed and retested with neutral hosts before any build.

### The build depends on a database
With the code unchanged and nothing listening at the database address, compile and TypeScript passed, then
prerendering failed on `/_not-found` ("Can't reach database server"): the root layout loads products,
categories and settings. **A real deployment build needs a reachable database.**

To continue, **only in the copy**, `lib/prisma/client.ts` was replaced by a read-only in-memory stand-in with
made-up data (it kept the `lib/env` import and rejected writes). Build-time queries were `findMany`,
`findUnique` and `count` reads on categories, products, settings, content pages and FAQ.

**So this does not validate** real queries, the Prisma adapter, the schema against a database, migrations, real
data, sign-in, checkout or admin pages beyond their redirect.

### Results (Next.js 16.4.6, `effect` 3.22.5, Prisma 7.10.1, macOS, Node 24)

| Check | Result |
|---|---|
| Mocked build | Passed: compile, TypeScript, 24/24 static pages |
| Route coverage | All 50 route files present in the build, plus Next.js's own error, not-found and favicon routes |
| Runtime requests | Public pages and 5 mock products 200; 23 admin URLs 307 to login; missing order 404; cron 503 because `CRON_SECRET` was unset |
| Security headers | Present on `/`, admin login, health, a static image and a 404. Admin login also `no-store` and `noindex`; no `X-Powered-By` seen |
| CSP | Present as configured in `next.config.ts` |
| `www` redirect | 308 to the apex domain |
| Image optimizer | Local PNG served as AVIF, WebP or PNG as requested (1.8 MB source; 6.6 KB AVIF at width 640) |
| Optimizer rejections | 400 for unlisted width, unlisted host, private Supabase path, SVG, and SVG named `.png` |
| Allowed Supabase public path | Passed URL validation, then 500 because the network was blocked. A real remote image was not tested |
| Size Guide | 3 tables matched in English and Arabic; correct default tab for 3 product types; sweatshirts L–5XL; none for kids or socks; pinned size column at 375px |

### Environment validation
Build failed, naming the variable, when each of these was empty or invalid: `NEXT_PUBLIC_SUPABASE_URL` (empty,
not a URL), `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (empty), `SUPABASE_SECRET_KEY` (too short), `DATABASE_URL`
(empty, not `postgres`).

- (Before the section 7 fix) Starting a good build **without `DATABASE_URL`** still printed "Ready". `/` and `/faq` returned 200 from
  prerendered pages; `/men`, a product, `/api/health` and `/admin/login` returned 500. Monitor `/api/health`,
  not only the home page.
- `lib/env.ts` checks only those four, and only format. It doesn't check `CRON_SECRET`, `ORDER_TOKEN_SECRET`,
  `NEXT_PUBLIC_SITE_URL`, `DIRECT_URL` or notification settings. `proxy.ts` and the Supabase helpers read
  their variables without that check.

### Hardening suggestion (not applied)
`next.config.ts` lets the image optimizer use public files from **any** `*.supabase.co` project. Limiting
`remotePatterns` to the store's own project host would stop others' images being processed by your server.

### Still needed before deploying
A build and smoke test against a dedicated test or staging database (see `TEST-DATABASE.md`), on the real
hosting platform, including a real Supabase image, admin sign-in and checkout.

## 7. Database health and failure handling (uncommitted)

| Situation | Before | After |
|---|---|---|
| Health: database answers | 200 `{"status":"ok"}` | Same |
| Health: connection refused | 503 `degraded` | Same, with one safe log line |
| Health: server accepts but never replies (real client, local fake server) | **No answer** (watched for 12 s) | 503 after about 5 s |
| Health: `DATABASE_URL` empty (real client) | **Route threw** (500 when seen in a build) | 503 |
| Query when the server never replies during connection | No connection timeout set | Failed after about 15 s |
| Whole-site outage, uncached page | 500, generic error, no title | 500, "can't load the store right now", titled; Try again re-fetches |
| Single page query fails | Error page; Try again used `reset()` | Same page; Try again uses `retry()` to re-fetch |
| Contact, subscribe, track, coupon, order, unsubscribe | Errors not handled by the action (placing an order was only partly covered) | A safe retry message |

- The health check shares one query between overlapping calls. It tests connectivity (`SELECT 1`), not the schema.
- The new health log line holds only the error class and code. `placeOrder`'s existing catch still logs the full
  error on the server.
- No fallback product or category data was added. Catalog read errors still throw (covered by a test).
- **Cached pages:** prebuilt pages such as `/` and `/faq` kept serving their build-time copy during the simulated
  outage, so they don't show database health. Monitor `/api/health`.
- **Limits:** the 15 s limit covers getting a connection. A query that stalls on an already open connection has
  no timeout (the health check's 5 s limit still applies to its own answer). Admin pages and actions, payment
  proof upload actions, the cron route and admin export were not changed. The upload button already catches
  errors but may show Next.js's generic message.
- The outage and recovery runs used a fake database client. The health and timeout rows use the real client
  against local fake servers. **No real database, outage or hosting platform was tested.**

## 8. Order stock and payment integrity (uncommitted)

Rule: an order holds stock and its coupon use exactly while it is not CANCELLED or REFUNDED.

| Problem | Fix |
|---|---|
| Cancel → reactivate → cancel returned stock twice (H1) | Leaving CANCELLED/REFUNDED reserves again, all or nothing, or is refused |
| Two cancellations could both release (H2) | First write is a conditional `UPDATE` that claims the order |
| Order audit written outside the transaction (H3) | Same transaction for update and delete |
| Delayed confirmation could revive a cancelled order | `confirmPayment`: one conditional update (PENDING and payment UNPAID/AWAITING/FAILED), audit inside. The button now works only for PENDING orders |
| "Not received" could overwrite Paid or Refunded | `rejectPayment`: conditional on UNPAID/AWAITING, audit inside |
| Screenshot attachment could overwrite a payment settled between its check and write | `attachPaymentProof`: conditional on UNPAID/AWAITING/FAILED. A refused upload leaves its file unlinked in storage |
| An old admin form could restore an older payment status or note | The save is conditional on status **and** `updatedAt` (millisecond column, confirmed in the database). Any newer write refuses the old form. Tabs opened before deployment must reload |

Behaviour to know: rejecting first and then confirming is still allowed (existing rule). A fresh admin form may
still set any payment status. Deletion is not version-checked (its stock release is protected). Order creation
and checkout code were not changed by these fixes.

**Evidence:** tests on an in-memory database model (31 + 28 + 33), which fail on the earlier code and when a
condition is removed; the real Prisma client against a fake driver showed single conditional updates for the
order claim and for confirmation. The new `rejectPayment`, upload and version conditions were not recorded that
way. **None of this proves PostgreSQL concurrency behaviour.**

## 9. Read-only inspection of the existing database (2026-11-25)

Method: a script outside the project; each session was a `READ ONLY` transaction, verified before other queries;
only `SELECT`/`WITH` statements; ended with `ROLLBACK`. No writes, migrations, seeds or write tests.

- PostgreSQL 17.6; default isolation `read committed`; `max_connections` 60; `lock_timeout` and
  `idle_in_transaction_session_timeout` are 0.
- Transaction pooler (6543) and session pooler (5432) reach the same data. Within one transaction the server
  connection stayed the same on both. Both app URLs and the Supabase URL name the same project.
- Migrations: 18 local, 18 applied, none pending, unknown, unfinished or rolled back; all checksums match.
- Schema: 182 of 182 model columns, nullability and enum values match. `Order.updatedAt` precision 3.
  Indexes, foreign keys, defaults and column types were not compared.
- Row-level security is enabled on all 16 public tables. The only policy found on `public` / `realtime.messages`
  is the admin-events listen policy.
- Rows: Product 127, ProductVariant 760, Order **1** (delivered, paid, cash), Customer 2, Coupon 2, AuditLog 685.
- No order matched: paid without date; paid date with unsettled payment; progressed transfer order unsettled;
  totals mismatch; no items; missing variant; likely duplicate. No reactivation, late confirmation or status
  mismatch was found in order audit history (6 entries: 3 updates, 3 deletions).
- No negative or reserved stock. 240 sizes are closed and 70 have zero stock. Both coupon counters are 0 and
  match their holding orders.

**Limits:** one existing order is very little evidence. Three orders were deleted and their data can't be
checked. The old code wrote audit entries separately. There is no stock ledger, so **stock quantities can't be
verified** against history or physical stock.

### Database connections do not request TLS (new, High)
With the URLs in `.env.local` (no `sslmode`) and the app's `pg` 8.23.1 settings, `pg` requests **no TLS**
(checked offline). `lib/prisma/client.ts` sets no `ssl` option. Earlier local reads in this review used the same
kind of connection and succeeded, which indicates the server accepts unencrypted connections. Credentials use the
database's authentication exchange (not examined), but queries and results, including customer data, would not be
encrypted. The inspection above turned TLS on itself, without certificate verification.
**Check the production (Vercel) variables.** Fix: configure TLS with certificate verification using Supabase's CA
certificate (`ssl: { ca, rejectUnauthorized: true }`), test it, then enable "Enforce SSL" in Supabase. Enabling
enforcement first could break the running site. Nothing was changed.

### Pooler, Prisma and transactions (code review)
- The app uses the transaction pooler at runtime and the session pooler for migrations, as documented.
- No `LISTEN`, session `SET`, advisory locks or temporary tables found in `app`/`lib`. `@prisma/adapter-pg` names
  prepared statements only when given a name generator; the app gives none.
- Interactive transactions: 4 order actions and checkout use `maxWait` 15 s / `timeout` 20 s.
  `updateProduct` uses Prisma's defaults (2 s / 5 s) with many queries. Two array transactions
  (`updateStock`, `moveProduct`) also exist; `moveProduct` updates every product.
- With no database lock timeout, a blocked write relies on application limits.
- Order fixes assume `read committed` (confirmed as the server default).
- `prisma.config.ts` loads the app's env files, so `db:migrate` targets this database. Don't run it casually.
- The `effect` override passes `prisma validate`; migrations with it remain untested.

## 10. Status of earlier operation findings

| ID | Finding | Status (uncommitted) |
|---|---|---|
| H1–H3 | Order stock and audit integrity | Fixed (section 8) |
| H4 | Checkout retry can duplicate an order | Fixed for retries from the same browser; no schema change |
| H5 | Admin stock save overwrites reservations | Fixed |
| H6 | Reminders report false success | Fixed |
| H7 | Storage error shows "No screenshot uploaded" | Fixed |
| M1 | Auth outage looks like wrong password / signed out | Fixed |
| M2 | Logs contain customer data or database host | Partly: the app's own log lines; not errors Next.js logs itself |
| M3 | Audit failure makes saved changes look failed | Fixed for admin changes (two password paths log best-effort) |
| M4 | Account and product deletion stop halfway | Mostly fixed; see section 12 |
| M5 | Payment proof errors, unverified attachment | Fixed; orphan files remain possible |
| M6 | Checkout lock order, coupon call, duplicate customers | Lock order and coupon call fixed; **duplicate customers open** |
| M7 | Export errors and silent row caps | Fixed (large exports are refused, not paged) |
| M8 | Silent admin upload failures | Fixed |
| Low | Admin retry, internal note, confirm button | Fixed. Other low items open |

## 11. H4–H7, database TLS and medium fixes (uncommitted)

### H4: duplicate orders (no schema change; an earlier note that one was needed was wrong)
The browser keeps a random key per checkout attempt (`localStorage`, up to 24 h, cleared on success). The server
derives the order's **primary key** from it with a server secret (`lib/orders/attempt.ts`). A retry returns the
saved order, even if stock has since run out. A simultaneous second insert violates the primary key and its
whole transaction (stock, coupon, customer) rolls back; it then returns the first order. If the same key arrives
with a different cart, address, name or payment method, or for a cancelled order, the customer is told the
earlier order number and the key is replaced; a different phone learns nothing. A commit whose reply is lost is
re-checked. Work after the commit can no longer report failure. The page keeps the form when the reply is lost.
Requests without a key behave as before.

### H5
The product form writes only changed sizes, each only if stock still equals the loaded value, all in one
transaction with its audit entry. The inventory board does the same per size and shows the current number on
conflict. Table rows are rebuilt when stock changes, so inputs can't keep an old number (checked by reading the
code; rendering tests cover the submitted values, not React's rebuild).

### H6
`/api/cron/transfer-reminders`: 503 if the database fails; 502 if reminders are due and no configured channel
delivers, or none is configured; 200 with `sent`/`failed` counts if at least one delivers; `stale` is the real total.

### H7
The order page distinguishes none, ready and "uploaded but can't be loaded" (error, exception or 8 s timeout).

### Database TLS
Findings (TLS handshake only; no login or query): both pooler ports present `*.pooler.supabase.com`, issued by
`Supabase Intermediate 2021 CA` under the self-signed `Supabase Root 2021 CA`. The hostname matches. **Standard
certificate stores don't trust it** (`SELF_SIGNED_CERT_IN_CHAIN`), so verification needs Supabase's CA file.
Per [Supabase's SSL page](https://supabase.com/docs/guides/platform/ssl-enforcement): the certificate is in the
dashboard's Database Settings → SSL Configuration; `verify-full` is its strongest recommended mode; unencrypted
connections are allowed until "Enforce SSL" is on; enforcement covers the pooler and immediately closes non-SSL
connections. Per [node-postgres](https://node-postgres.com/features/ssl): `sslmode`/`sslrootcert` etc. in the URL
replace the `ssl` object.

Code added (does nothing until configured): `lib/database-tls.ts`. With `DATABASE_CA_CERT` set, the app connects
with `ssl: { ca, rejectUnauthorized: true }` (Node also checks the hostname). It throws on a non-PEM value or
conflicting URL parameters. Tested against a local fake server with throwaway certificates and the real `pg`
client; **not tested with Supabase's certificate or pooler**. No environment file or setting was changed
(`.env.example`, the blank template, documents the variable).

Safe rollout:
1. Download the CA certificate from the Supabase dashboard (not from a TLS handshake).
2. Put its PEM text in `DATABASE_CA_CERT` on a preview environment; check `/api/health` and real pages.
3. Do the same in production; verify.
4. Migrations and scripts don't use this variable. For the Prisma CLI use
   `?sslmode=verify-full&sslrootcert=<path>` in `DIRECT_URL` only, and test it. `scripts/*` and `prisma/seed.ts`
   create their own clients and are unchanged.
5. Only after every client uses TLS (including other tools), enable "Enforce SSL".

### Medium and low
- Sign-in outages: login, session check, proxy (503), export and password change report unavailability. Access is
  still denied.
- Admin changes and their audit entries commit together; the store cache refreshes only after commit. App-wide
  transaction limits are now 15 s / 20 s.
- Product deletion refreshes the store before image cleanup, which can't fail the action. A new admin's sign-in
  account is removed if saving fails. Role changes save before a password reset, with an exact message.
- The app's own log lines no longer include provider response bodies or full database errors.
- Payment proof: plain error messages, and the file must exist in storage before it is attached.
- Export: clear 503; refuses over-limit files; each export is recorded in the audit log (no record, no file).
- Checkout locks stock in a fixed order and handles a failed coupon call. Admin upload failures are shown.
- Admin retry re-fetches; internal notes can be cleared; the confirm button shows only for pending orders.

### Evidence
302 tests pass, 11 integration tests skipped; 10 repeated runs without failures; lint, typecheck,
`prisma validate`, both audit commands pass (the full suite and repeats ran before the transaction-limit line was
added; tests, lint and typecheck were rerun after it). Removing each of 11 key protections made tests fail.
Database, storage, auth and providers are mocked; the TLS tests use a local fake server. **Mocked concurrency
tests model PostgreSQL; they don't prove it.**

## 12. Every remaining issue

### A. Open in the code
| Issue | Note |
|---|---|
| Database connections unencrypted until TLS is configured | High. Section 11 |
| H4 does not cover another device or browser, cleared or blocked storage, retries after 24 h, or pages loaded before deployment | Matching on phone and basket would block real repeat orders. Changing the signing secret also forgets earlier attempts |
| Emails and alerts have no retry or record | A crash after commit loses them; a replayed order doesn't resend |
| Duplicate customers for phone-only orders (M6) | A reliable fix needs a unique index: a schema change needing approval |
| Last-super-admin check isn't atomic | Two simultaneous demotions could remove both. Needs a locked or serializable transaction, proven on PostgreSQL |
| New-admin cleanup after a lost commit reply can leave an admin row with no sign-in | Delete the row and re-add |
| Errors that nothing catches are logged by Next.js with their messages | May include the database host or query values |
| Orphan files: refused or failed proof uploads, failed image cleanup | Needs a cleanup job. Storage buckets are still created on each upload request; verify bucket limits |
| Exports over the limit are refused | Needs paging |
| No general query timeout; no app timeout on auth or most storage calls; no database lock timeout | |
| Rate limits are per server instance and trust `x-forwarded-for` | |
| Heavy dashboard and report queries; reordering renumbers every product in one transaction | |
| Editing a product can delete a size that has orders (those items lose their stock link) | Existing behaviour |
| Missing from earlier sections: Meta Pixel CSP (3) and size chart questions (5) | Need owner input |

### B. Needs a disposable database
Real concurrency for: duplicate-key checkout, stock compare-and-set, order claim, payment confirmation,
rejection, upload and admin saves; reactivation against checkout including deadlocks; last-item and coupon-limit
competition; audit-failure rollback; interactive transactions with writes through the transaction pooler and the
new 15 s / 20 s limits; Prisma's real error codes for the duplicate key; the 11 integration tests; migrations from
an empty database with current dependencies.

### C. Needs a hosted, production-like environment (not live data)
A production build of the current code (typecheck doesn't enforce all server-action and client/server rules);
admin and checkout flows in a real browser, including a deliberately dropped reply; the proxy's 503 on the
hosting runtime; Supabase Auth outage responses; storage `list`, signed URLs and uploads with real buckets;
Resend and Telegram delivery and failure responses; the external cron scheduler and its handling of 502/503
(no schedule is configured in the repository); verified TLS with Supabase's certificate and pooler; Vercel's
environment variables; log contents; GitHub Actions (not run); Linux and Node 22; Meta Pixel in Events Manager.

## Suggested order before deploying

1. Check production database settings and plan the TLS rollout (section 11).
2. Review the uncommitted changes.
3. Run a production build and a browser smoke test on a preview that does not use live data.
4. Prove concurrency and run the integration tests on a disposable database, or record that you accept deploying
   without that proof.
5. Check the cron scheduler, notification providers and storage on the preview.
6. Get TEMA's answers on size chart items 5a–5c; check the Meta Pixel.
7. Old checkout and admin tabs need reloading after deployment.
