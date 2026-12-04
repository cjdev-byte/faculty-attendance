"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { verifyPassword, hashPassword } from "@/lib/auth";
import { createSessionCookie, destroySession, getPasswordChangeUser } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import {
  LoginThrottledError,
  assertLoginAllowed,
  clearLoginFailures,
  loginAttemptKeys,
  recordFailedLogin,
} from "@/lib/login-security";

export type LoginState = { error?: string };

// Used only to keep failed lookups from being measurably faster than a bcrypt
// comparison. It is never accepted as a valid password.
const DUMMY_PASSWORD_HASH = "$2a$10$F/XWpFwmc.flkUVeBhEYOuMmlQM156oJb8N3at6To15eNze8VsFS.";

async function loginKeys(username: string): Promise<string[]> {
  const requestHeaders = await headers();
  const forwarded = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || requestHeaders.get("x-real-ip")?.trim() || "unknown";
  return loginAttemptKeys(username, ip.slice(0, 100));
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");
  if (!username || !password) return { error: "Enter your username and password." };

  const keys = await loginKeys(username);
  try {
    assertLoginAllowed(keys);
  } catch (error) {
    if (error instanceof LoginThrottledError) return { error: error.publicMessage };
    throw error;
  }

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !user.active) {
    await verifyPassword(password, DUMMY_PASSWORD_HASH);
    recordFailedLogin(keys);
    return { error: "Invalid username or password." };
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    recordFailedLogin(keys);
    await writeAudit(
      user.id,
      "login.failed",
      `Failed sign-in for ${user.username} from ${keys.find((k) => k.startsWith("ip:")) ?? "unknown"}.`,
    );
    return { error: "Invalid username or password." };
  }

  clearLoginFailures(keys);
  await createSessionCookie(user.id, user.passwordHash);
  await writeAudit(user.id, "login", `User ${user.username} signed in`);
  if (user.mustChangePassword) redirect("/change-password");
  redirect("/dashboard");
}

export async function logoutAction() {
  const user = await getPasswordChangeUser();
  if (user) await writeAudit(user.id, "logout", `User ${user.username} signed out`);
  await destroySession();
  redirect("/login");
}

export type ChangePasswordState = { error?: string; ok?: boolean };

export async function changePasswordAction(
  _prev: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const user = await getPasswordChangeUser();
  if (!user) redirect("/login");

  const current = String(formData.get("current") || "");
  const next = String(formData.get("next") || "");
  const confirm = String(formData.get("confirm") || "");

  if (next.length < 8) return { error: "New password must be at least 8 characters." };
  if (next !== confirm) return { error: "New passwords do not match." };

  const record = await prisma.user.findUnique({ where: { id: user.id } });
  if (!record) redirect("/login");
  const ok = await verifyPassword(current, record.passwordHash);
  if (!ok) return { error: "Current password is incorrect." };

  const passwordHash = await hashPassword(next);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash, mustChangePassword: false },
  });
  // Keep the current browser signed in with a token bound to the new hash;
  // every other session issued for the old password stops working.
  await createSessionCookie(user.id, passwordHash);
  await writeAudit(user.id, "change_password", `User ${user.username} changed password`);
  redirect("/dashboard");
}
