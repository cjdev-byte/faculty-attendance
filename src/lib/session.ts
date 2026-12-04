import crypto from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { PermissionKey } from "@/lib/permissions";
import { canUseAppWithSession, passwordChangeRequiredMessage } from "@/lib/session-policy";
import { resolveSessionSecret } from "@/lib/session-secret";

const COOKIE_NAME = "fa_session";
const MAX_AGE_SECONDS = 60 * 60 * 12; // 12 hours

function secret(): string {
  return resolveSessionSecret();
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

/** A non-reversible fingerprint of the current password hash. */
function passwordVersion(passwordHash: string): string {
  return crypto.createHash("sha256").update(passwordHash).digest("base64url").slice(0, 24);
}

function createToken(userId: number, passwordHash: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: userId,
      exp: Date.now() + MAX_AGE_SECONDS * 1000,
      pv: passwordVersion(passwordHash),
    }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

type SessionPayload = { uid: number; exp: number; pv: string };

function readToken(token: string): SessionPayload | null {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SessionPayload;
    if (!Number.isInteger(data.uid) || data.uid <= 0) return null;
    if (!data.exp || data.exp < Date.now()) return null;
    if (typeof data.pv !== "string" || !data.pv) return null;
    return data;
  } catch {
    return null;
  }
}

function isSecureCookie(): boolean {
  const configured = process.env.SESSION_COOKIE_SECURE;
  if (configured === "true") return true;
  if (configured === "false") return false;
  return process.env.NODE_ENV === "production";
}

export async function createSessionCookie(userId: number, passwordHash: string) {
  const store = await cookies();
  store.set(COOKIE_NAME, createToken(userId, passwordHash), {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureCookie(),
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function destroySession() {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export type CurrentUser = {
  id: number;
  name: string;
  username: string;
  active: boolean;
  mustChangePassword: boolean;
  roles: string[];
  permissions: string[];
};

async function loadUser(userId: number, expectedPasswordVersion?: string): Promise<CurrentUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      userRoles: {
        include: {
          role: {
            include: {
              rolePermissions: { include: { permission: true } },
            },
          },
        },
      },
    },
  });
  if (!user || !user.active) return null;
  // A password change or administrator reset rewrites passwordHash, so tokens
  // issued before that write stop resolving immediately.
  if (expectedPasswordVersion && passwordVersion(user.passwordHash) !== expectedPasswordVersion) {
    return null;
  }
  const roles = user.userRoles.map((ur) => ur.role.name);
  const permissions = Array.from(
    new Set(
      user.userRoles.flatMap((ur) => ur.role.rolePermissions.map((rp) => rp.permission.name)),
    ),
  );
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    active: user.active,
    mustChangePassword: user.mustChangePassword,
    roles,
    permissions,
  };
}

async function readCurrentUser(): Promise<CurrentUser | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = readToken(token);
  if (!payload) return null;
  return loadUser(payload.uid, payload.pv);
}

/**
 * Default session view for application pages, server actions and API routes.
 * A signed-in user who still has to change a temporary password is treated as
 * not authorized until that change is complete.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const user = await readCurrentUser();
  return canUseAppWithSession(user) ? user : null;
}

/** Only for the login and change-password flows themselves. */
export async function getPasswordChangeUser(): Promise<CurrentUser | null> {
  return readCurrentUser();
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getPasswordChangeUser();
  if (!user) redirect("/login");
  if (!canUseAppWithSession(user)) redirect("/change-password");
  return user;
}

export function hasPermission(user: CurrentUser | null, permission: PermissionKey): boolean {
  return !!user && user.permissions.includes(permission);
}

export async function requirePermission(permission: PermissionKey): Promise<CurrentUser> {
  const user = await requireUser();
  if (!hasPermission(user, permission)) {
    redirect("/dashboard?denied=1");
  }
  return user;
}

// For server actions / route handlers: throws instead of redirecting.
export async function assertPermission(permission: PermissionKey): Promise<CurrentUser> {
  const user = await getPasswordChangeUser();
  if (!user) throw new Error("Not authenticated");
  if (!canUseAppWithSession(user)) throw new Error(passwordChangeRequiredMessage());
  if (!hasPermission(user, permission)) throw new Error("Not authorized");
  return user;
}
