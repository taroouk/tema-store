import { timingSafeEqual } from "node:crypto";

import { siteConfig } from "@/constants/site";
import { logFailure } from "@/lib/log-failure";
import { sendEmail, sendTelegram } from "@/lib/notify";
import { prisma } from "@/lib/prisma/client";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/**
 * Daily reminder about InstaPay / wallet orders that are still waiting for you to confirm the payment.
 * (Stock stays reserved for them, so a forgotten transfer would otherwise hold stock indefinitely.)
 *
 * Call it once a day from any scheduler:  GET /api/cron/transfer-reminders  with header
 *   Authorization: Bearer <CRON_SECRET>      (Vercel Cron sends exactly this)
 * Nothing is cancelled automatically — a late payment must never lose a customer their order.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return new Response("Disabled: CRON_SECRET is not set", { status: 503 });

  const given = Buffer.from(request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "");
  const expected = Buffer.from(secret);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }

  let settings: Awaited<ReturnType<typeof getSettings>>;
  let total: number;
  let stale: { number: number; customerName: string; total: unknown; paymentReference: string | null; createdAt: Date }[];
  try {
    settings = await getSettings();
    const cutoff = new Date(Date.now() - settings.unpaidHoldHours * 3_600_000);
    const where = {
      paymentMethod: { in: ["INSTAPAY" as const, "WALLET" as const] },
      paymentStatus: { in: ["AWAITING_VERIFICATION" as const, "UNPAID" as const] },
      status: { notIn: ["CANCELLED" as const, "REFUNDED" as const, "DELIVERED" as const] },
      createdAt: { lt: cutoff },
    };
    total = await prisma.order.count({ where });
    stale = await prisma.order.findMany({
      where,
      orderBy: { createdAt: "asc" },
      take: 50,
      select: { number: true, customerName: true, total: true, paymentReference: true, createdAt: true },
    });
  } catch (e) {
    logFailure("transfer reminders", e);
    return Response.json({ error: "Temporarily unavailable" }, { status: 503 });
  }
  if (!stale.length) return Response.json({ stale: 0, sent: 0, failed: 0 });

  const lines = [
    `⏰ ${total} transfer order${total === 1 ? "" : "s"} waiting for payment confirmation for more than ${settings.unpaidHoldHours}h:`,
    ...stale.map((o) => `• #${o.number} ${o.customerName} — EGP ${Number(o.total)} (ref ${o.paymentReference ?? "n/a"})`),
    ...(total > stale.length ? [`…and ${total - stale.length} more.`] : []),
    `Confirm or cancel them: ${siteConfig.url}/admin/orders?pay=verify`,
  ];

  // Only channels that are set up count: an unconfigured one is neither a success nor a failure.
  const attempts: Promise<boolean>[] = [];
  const to = process.env.ORDER_NOTIFY_EMAIL || settings.supportEmail;
  if (to && process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
    attempts.push(sendEmail({ to, subject: `${total} transfer order(s) need your attention`, html: `<pre style="font:14px/22px Arial;white-space:pre-wrap">${lines.join("\n").replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>`, text: lines.join("\n") }));
  }
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) attempts.push(sendTelegram(lines.join("\n")));

  const results = await Promise.allSettled(attempts);
  const sent = results.filter((r) => r.status === "fulfilled" && r.value === true).length;
  const failed = results.length - sent;

  // Nobody was told: answer with an error so the scheduler records a failure and can retry.
  if (sent === 0) {
    const error = results.length ? "Every reminder channel failed" : "No reminder channel is configured";
    console.error(`[transfer reminders] ${error}`);
    return Response.json({ stale: total, sent, failed, error }, { status: 502 });
  }
  return Response.json({ stale: total, sent, failed });
}
