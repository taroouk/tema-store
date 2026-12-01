import { recordVisit } from "@/lib/analytics/visits";
import { logFailure } from "@/lib/log-failure";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const AUTOMATED = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|curl|wget|python|monitor|uptime/i;
/** Only staff sign in to this store, so a Supabase session cookie means an admin's browser. */
const ADMIN_COOKIE = /(?:^|;\s*)sb-[a-z0-9]+-auth-token(?:\.\d+)?=/i;

/** Requests from this site's own pages only. */
function sameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  try {
    return new URL(request.headers.get("origin") ?? "").host === request.headers.get("host");
  } catch {
    return false;
  }
}

/** Counts a store page view. Stores no IP, cookie or page address, and always answers 204. */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  // Preview deployments must not add to the live figures.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") return done;
  const agent = request.headers.get("user-agent") ?? "";
  if (!sameOrigin(request) || !agent || AUTOMATED.test(agent) || ADMIN_COOKIE.test(request.headers.get("cookie") ?? "")) return done;
  if (!(await rateLimit("visit", 120, 10 * 60_000))) return done;

  try {
    const body = (await request.json().catch(() => null)) as { newVisitor?: unknown } | null;
    if (typeof body?.newVisitor === "boolean") await recordVisit(body.newVisitor);
  } catch (e) {
    logFailure("record visit", e);
  }
  return done;
}
