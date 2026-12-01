import "server-only";

import { logFailure } from "@/lib/log-failure";
import { prisma } from "@/lib/prisma/client";

/** The calendar day in Egypt, as YYYY-MM-DD. */
export const cairoDay = (date = new Date()) => date.toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

/** `days` consecutive days ending with `last`, oldest first. */
function daysEnding(last: string, days: number) {
  const end = Date.parse(`${last}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => new Date(end - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

/** Adds one page view, and one visitor if this browser hasn't been counted today. */
export async function recordVisit(newVisitor: boolean) {
  const visitor = newVisitor ? 1 : 0;
  // One statement, so simultaneous visits can't lose counts or collide on a new day.
  await prisma.$executeRaw`INSERT INTO "SiteVisitDay" ("day", "visitors", "views") VALUES (${cairoDay()}::date, ${visitor}, 1)
    ON CONFLICT ("day") DO UPDATE SET "visitors" = "SiteVisitDay"."visitors" + ${visitor}, "views" = "SiteVisitDay"."views" + 1`;
}

export type VisitStats = {
  today: number;
  visitors: number;
  views: number;
  days: { day: string; visitors: number; views: number }[];
};

/** Null when the figures can't be read (for example before the table exists): the dashboard still loads. */
export async function loadVisitStats(range: number, now = new Date()): Promise<VisitStats | null> {
  try {
    const wanted = daysEnding(cairoDay(now), range);
    const rows = await prisma.siteVisitDay.findMany({ where: { day: { gte: new Date(`${wanted[0]}T00:00:00Z`) } } });
    const byDay = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), r]));
    const days = wanted.map((day) => ({ day, visitors: byDay.get(day)?.visitors ?? 0, views: byDay.get(day)?.views ?? 0 }));
    return {
      today: days[days.length - 1].visitors,
      visitors: days.reduce((n, d) => n + d.visitors, 0),
      views: days.reduce((n, d) => n + d.views, 0),
      days,
    };
  } catch (e) {
    logFailure("visit stats", e);
    return null;
  }
}
