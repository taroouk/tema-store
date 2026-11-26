"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { audit } from "@/lib/admin/audit";
import { withMessage } from "@/lib/admin/format";
import { requireAdmin } from "@/lib/auth/session";
import { logFailure } from "@/lib/log-failure";
import { prisma } from "@/lib/prisma/client";
import { createAdminClient } from "@/lib/supabase/admin";

const BACK = "/admin/admins";
const Role = z.enum(["SUPER_ADMIN", "ADMIN", "EDITOR", "SUPPORT"]);

const Create = z.object({
  email: z.string().email(),
  name: z.string().trim().min(1).max(100),
  password: z.string().min(10, "Password must be at least 10 characters").max(128),
  role: Role,
});

export async function createAdmin(formData: FormData) {
  const me = await requireAdmin("admins:manage");
  const r = Create.safeParse(Object.fromEntries(formData));
  if (!r.success) redirect(withMessage(BACK, "error", r.error.issues[0].message));

  const supabase = createAdminClient();
  const { data, error } = await supabase.auth.admin.createUser({
    email: r.data.email,
    password: r.data.password,
    email_confirm: true,
  });
  if (error || !data.user) {
    // Fixed messages: the provider's own text is not put in the page address.
    const exists = /already|registered|exists/i.test(error?.message ?? "");
    if (!exists) logFailure("create admin sign-in", error);
    redirect(withMessage(BACK, "error", exists ? "A sign-in account with that email already exists" : "Could not create the sign-in account. Try again."));
  }

  const userId = data.user.id;
  let saved = true;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.adminUser.create({ data: { id: userId, email: r.data.email, name: r.data.name, role: r.data.role } });
      await audit(me, { action: "create", entity: "AdminUser", entityId: userId, summary: `Added admin ${r.data.email} (${r.data.role})` }, tx);
    });
  } catch (e) {
    logFailure("create admin record", e);
    saved = false;
  }
  if (!saved) {
    // Remove the sign-in account just made, so trying again works. (If the save did commit and only
    // its reply was lost, the admin row stays without a sign-in: delete it and add the person again.)
    let removed = false;
    try {
      removed = !(await supabase.auth.admin.deleteUser(userId)).error;
    } catch (e) {
      logFailure("remove orphan sign-in", e);
    }
    redirect(withMessage(BACK, "error", removed ? "The admin was not created. Try again." : "The admin was not created, but a sign-in account was left behind. Remove it in Supabase Authentication, then try again."));
  }
  revalidatePath(BACK);
  redirect(withMessage(BACK, "ok", "Admin created"));
}

export async function updateAdmin(id: string, formData: FormData) {
  const me = await requireAdmin("admins:manage");
  const role = Role.safeParse(formData.get("role"));
  if (!role.success) redirect(withMessage(BACK, "error", "Invalid role"));
  const isActive = formData.get("isActive") === "on";
  const password = String(formData.get("password") ?? "");

  const target = await prisma.adminUser.findUniqueOrThrow({ where: { id } });
  const losesSuper = target.role === "SUPER_ADMIN" && (role.data !== "SUPER_ADMIN" || !isActive);
  if (losesSuper) {
    const supers = await prisma.adminUser.count({ where: { role: "SUPER_ADMIN", isActive: true } });
    if (supers <= 1) redirect(withMessage(BACK, "error", "There must be at least one active super admin"));
  }
  if (id === me.id && !isActive) redirect(withMessage(BACK, "error", "You cannot deactivate yourself"));

  if (password && password.length < 10) redirect(withMessage(BACK, "error", "Password must be at least 10 characters"));

  // Database first: if it fails, nothing at all has changed.
  await prisma.$transaction(async (tx) => {
    await tx.adminUser.update({ where: { id }, data: { role: role.data, isActive } });
    await audit(me, { action: "update", entity: "AdminUser", entityId: id, summary: `Updated ${target.email}: role ${role.data}, ${isActive ? "active" : "disabled"}` }, tx);
  });

  if (password) {
    let changed = false;
    try {
      const { error } = await createAdminClient().auth.admin.updateUserById(id, { password });
      if (error) logFailure("reset admin password", error);
      changed = !error;
    } catch (e) {
      logFailure("reset admin password", e);
    }
    if (!changed) {
      revalidatePath(BACK);
      redirect(withMessage(BACK, "error", "Role and status were saved, but the password was NOT changed. Try the password again."));
    }
    // The password is already changed: a failed log entry must not report otherwise.
    await audit(me, { action: "update", entity: "AdminUser", entityId: id, summary: `Reset password for ${target.email}` }).catch((e) => logFailure("audit password reset", e));
  }
  revalidatePath(BACK);
  redirect(withMessage(BACK, "ok", "Admin updated"));
}
