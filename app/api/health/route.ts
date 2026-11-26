import { checkDatabase } from "@/lib/health";

export const dynamic = "force-dynamic";

/** Liveness + database readiness probe for uptime monitors / load balancers. No details are leaked. */
export async function GET() {
  const healthy = await checkDatabase();
  return Response.json(
    { status: healthy ? "ok" : "degraded" },
    { status: healthy ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
