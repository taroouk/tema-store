"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { AUTH_UNAVAILABLE, isAuthOutage } from "@/lib/auth/outage";
import { logFailure } from "@/lib/log-failure";
import { prisma } from "@/lib/prisma/client";
import { rateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

const Credentials = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function signIn(formData: FormData) {
  const parsed = Credentials.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) redirect("/admin/login?error=Invalid+email+or+password");

  // Slow down password guessing from one address (Supabase also rate-limits on its side).
  if (!(await rateLimit("admin-login", 8, 10 * 60_000))) redirect("/admin/login?error=Too+many+attempts.+Try+again+in+a+few+minutes");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  const unavailable = `/admin/login?error=${encodeURIComponent(AUTH_UNAVAILABLE)}`;
  if (isAuthOutage(error)) redirect(unavailable);

  // Same message for every credential failure so accounts can't be enumerated.
  if (error || !data.user) redirect("/admin/login?error=Invalid+email+or+password");

  let admin: { isActive: boolean } | null = null;
  let lookupFailed = false;
  try {
    admin = await prisma.adminUser.findUnique({ where: { id: data.user.id } });
  } catch (e) {
    logFailure("admin sign-in", e);
    lookupFailed = true;
  }
  if (lookupFailed) {
    // Don't leave a half-finished sign-in behind.
    await supabase.auth.signOut().catch(() => undefined);
    redirect(unavailable);
  }
  if (!admin || !admin.isActive) {
    await supabase.auth.signOut();
    redirect("/admin/login?error=Invalid+email+or+password");
  }

  redirect("/admin");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
