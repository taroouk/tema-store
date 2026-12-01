-- Daily visitor totals for the admin dashboard. Adds one table; changes nothing existing.
-- CreateTable
CREATE TABLE "SiteVisitDay" (
    "day" DATE NOT NULL,
    "visitors" INTEGER NOT NULL DEFAULT 0,
    "views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SiteVisitDay_pkey" PRIMARY KEY ("day")
);


-- Row Level Security: server-only access (see 20261022000100_enable_rls)
ALTER TABLE "SiteVisitDay" ENABLE ROW LEVEL SECURITY;
