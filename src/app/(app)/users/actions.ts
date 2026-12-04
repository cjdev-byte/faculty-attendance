"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { assertPermission } from "@/lib/session";
import { PERMISSIONS, DEAN_ROLE_NAME } from "@/lib/permissions";
import { hashPassword } from "@/lib/auth";
import { missingTargetPermissions } from "@/lib/user-management-policy";

export type ActionResult = { ok: boolean; message: string };

function positiveInt(raw: FormDataEntryValue | null | undefined): number | null {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : null;
}

function positiveIds(values: FormDataEntryValue[]): number[] {
  return Array.from(
    new Set(values.map((value) => Number(value)).filter((n) => Number.isInteger(n) && n > 0)),
  );
}

async function permissionsForRoles(roleIds: number[]): Promise<Set<string>> {
  const rows = await prisma.rolePermission.findMany({
    where: { roleId: { in: roleIds } },
    include: { permission: true },
  });
  return new Set(rows.map((r) => r.permission.name));
}

async function activeDeanCount(excludeUserId?: number): Promise<number> {
  return prisma.user.count({
    where: {
      active: true,
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      userRoles: { some: { role: { name: DEAN_ROLE_NAME } } },
    },
  });
}

function roleIdsFrom(formData: FormData): number[] {
  return positiveIds(formData.getAll("roleIds"));
}

export async function createUser(formData: FormData): Promise<ActionResult> {
  const actor = await assertPermission(PERMISSIONS.USERS_MANAGE);
  const name = String(formData.get("name") || "").trim();
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");
  const roleIds = roleIdsFrom(formData);

  if (!name || !username) return { ok: false, message: "Name and username are required." };
  if (password.length < 8) return { ok: false, message: "Password must be at least 8 characters." };
  if (roleIds.length === 0) return { ok: false, message: "Assign at least one role." };

  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) return { ok: false, message: "That username is already taken." };

  const roleCount = await prisma.role.count({ where: { id: { in: roleIds } } });
  if (roleCount !== roleIds.length) return { ok: false, message: "One or more roles were not found." };

  // A user may only grant permissions they themselves hold.
  const requested = await permissionsForRoles(roleIds);
  for (const permission of requested) {
    if (!actor.permissions.includes(permission)) {
      return { ok: false, message: `You cannot grant the permission "${permission}".` };
    }
  }

  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { name, username, passwordHash, mustChangePassword: true },
    });
    await tx.userRole.createMany({
      data: roleIds.map((roleId) => ({ userId: user.id, roleId })),
    });
    await tx.auditLog.create({
      data: { userId: actor.id, action: "user.create", details: `Created user ${username}` },
    });
  });
  revalidatePath("/users");
  return { ok: true, message: `Created user ${username}.` };
}

export async function assignRoles(formData: FormData): Promise<ActionResult> {
  const actor = await assertPermission(PERMISSIONS.USERS_MANAGE);
  const userId = positiveInt(formData.get("userId"));
  const roleIds = roleIdsFrom(formData);
  if (userId === null) return { ok: false, message: "User not found." };
  if (roleIds.length === 0) return { ok: false, message: "A user must have at least one role." };

  const roleCount = await prisma.role.count({ where: { id: { in: roleIds } } });
  if (roleCount !== roleIds.length) return { ok: false, message: "One or more roles were not found." };

  const deanRole = await prisma.role.findUnique({ where: { name: DEAN_ROLE_NAME } });

  const requested = await permissionsForRoles(roleIds);
  for (const permission of requested) {
    if (!actor.permissions.includes(permission)) {
      return { ok: false, message: `You cannot grant the permission "${permission}".` };
    }
  }

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) return { ok: false, message: "User not found." };

  const keepsDean = deanRole ? roleIds.includes(deanRole.id) : false;
  if (target.active && deanRole && !keepsDean && (await activeDeanCount(userId)) === 0) {
    return { ok: false, message: "At least one active Dean must remain." };
  }

  await prisma.$transaction([
    prisma.userRole.deleteMany({ where: { userId } }),
    prisma.userRole.createMany({ data: roleIds.map((roleId) => ({ userId, roleId })) }),
    prisma.auditLog.create({
      data: {
        userId: actor.id,
        action: "user.roles",
        details: `Updated roles for user #${userId}`,
      },
    }),
  ]);
  revalidatePath("/users");
  return { ok: true, message: "Roles updated." };
}

export async function toggleUserActive(formData: FormData): Promise<ActionResult> {
  const actor = await assertPermission(PERMISSIONS.USERS_MANAGE);
  const userId = positiveInt(formData.get("userId"));
  if (userId === null) return { ok: false, message: "User not found." };

  const target = await prisma.user.findUnique({
    where: { id: userId },
    include: { userRoles: { include: { role: true } } },
  });
  if (!target) return { ok: false, message: "User not found." };
  if (target.id === actor.id) return { ok: false, message: "You cannot deactivate your own account." };

  if (target.active) {
    const isDean = target.userRoles.some((ur) => ur.role.name === DEAN_ROLE_NAME);
    if (isDean && (await activeDeanCount(userId)) === 0) {
      return { ok: false, message: "At least one active Dean must remain." };
    }
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { active: !target.active } }),
    prisma.auditLog.create({
      data: {
        userId: actor.id,
        action: "user.toggle",
        details: `User #${userId} active=${!target.active}`,
      },
    }),
  ]);
  revalidatePath("/users");
  return { ok: true, message: target.active ? "User deactivated." : "User activated." };
}

export async function resetPassword(formData: FormData): Promise<ActionResult> {
  const actor = await assertPermission(PERMISSIONS.USERS_MANAGE);
  const userId = positiveInt(formData.get("userId"));
  const password = String(formData.get("password") || "");
  if (userId === null) return { ok: false, message: "User not found." };
  if (password.length < 8) return { ok: false, message: "Password must be at least 8 characters." };

  const target = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      userRoles: {
        include: {
          role: {
            include: { rolePermissions: { include: { permission: true } } },
          },
        },
      },
    },
  });
  if (!target) return { ok: false, message: "User not found." };

  const targetPermissions = Array.from(
    new Set(
      target.userRoles.flatMap((ur) =>
        ur.role.rolePermissions.map((rp) => rp.permission.name),
      ),
    ),
  );
  const missing = missingTargetPermissions(actor.permissions, targetPermissions);
  if (missing.length > 0) {
    return {
      ok: false,
      message: `You cannot reset this user's password. They have permissions you do not hold: ${missing.join(", ")}.`,
    };
  }

  const passwordHash = await hashPassword(password);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: true },
    }),
    prisma.auditLog.create({
      data: {
        userId: actor.id,
        action: "user.reset_password",
        details: `Reset password for user #${userId}`,
      },
    }),
  ]);
  revalidatePath("/users");
  return { ok: true, message: "Password reset. The user must change it at next login." };
}

export async function createRole(formData: FormData): Promise<ActionResult> {
  const actor = await assertPermission(PERMISSIONS.ROLES_MANAGE);
  const name = String(formData.get("name") || "").trim();
  const description = String(formData.get("description") || "").trim() || null;
  const permissionIds = positiveIds(formData.getAll("permissionIds"));
  if (!name) return { ok: false, message: "Role name is required." };

  const exists = await prisma.role.findUnique({ where: { name } });
  if (exists) return { ok: false, message: "That role already exists." };

  const permissions = await prisma.permission.findMany({
    where: { id: { in: permissionIds } },
  });
  if (permissions.length !== permissionIds.length) {
    return { ok: false, message: "One or more permissions were not found." };
  }
  for (const p of permissions) {
    if (!actor.permissions.includes(p.name)) {
      return { ok: false, message: `You cannot grant the permission "${p.name}".` };
    }
  }

  await prisma.$transaction(async (tx) => {
    const role = await tx.role.create({ data: { name, description } });
    if (permissionIds.length > 0) {
      await tx.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({ roleId: role.id, permissionId })),
      });
    }
    await tx.auditLog.create({
      data: { userId: actor.id, action: "role.create", details: `Created role ${name}` },
    });
  });
  revalidatePath("/users");
  return { ok: true, message: `Created role ${name}.` };
}

export async function updateRolePermissions(formData: FormData): Promise<ActionResult> {
  const actor = await assertPermission(PERMISSIONS.ROLES_MANAGE);
  const roleId = positiveInt(formData.get("roleId"));
  const permissionIds = positiveIds(formData.getAll("permissionIds"));
  if (roleId === null) return { ok: false, message: "Role not found." };

  const role = await prisma.role.findUnique({ where: { id: roleId } });
  if (!role) return { ok: false, message: "Role not found." };

  const permissions = await prisma.permission.findMany({ where: { id: { in: permissionIds } } });
  if (permissions.length !== permissionIds.length) {
    return { ok: false, message: "One or more permissions were not found." };
  }
  for (const p of permissions) {
    if (!actor.permissions.includes(p.name)) {
      return { ok: false, message: `You cannot grant the permission "${p.name}".` };
    }
  }

  await prisma.$transaction([
    prisma.rolePermission.deleteMany({ where: { roleId } }),
    prisma.rolePermission.createMany({
      data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
    }),
    prisma.auditLog.create({
      data: {
        userId: actor.id,
        action: "role.permissions",
        details: `Updated permissions for role #${roleId}`,
      },
    }),
  ]);
  revalidatePath("/users");
  return { ok: true, message: "Role permissions updated." };
}

export async function deleteRole(formData: FormData): Promise<ActionResult> {
  const actor = await assertPermission(PERMISSIONS.ROLES_MANAGE);
  const roleId = positiveInt(formData.get("roleId"));
  if (roleId === null) return { ok: false, message: "Role not found." };

  const role = await prisma.role.findUnique({
    where: { id: roleId },
    include: { userRoles: true },
  });
  if (!role) return { ok: false, message: "Role not found." };
  if (!role.canDelete) return { ok: false, message: "This role is protected and cannot be deleted." };
  if (role.userRoles.length > 0)
    return { ok: false, message: "Remove this role from all users before deleting it." };

  await prisma.$transaction([
    prisma.role.delete({ where: { id: roleId } }),
    prisma.auditLog.create({
      data: {
        userId: actor.id,
        action: "role.delete",
        details: `Deleted role ${role.name}`,
      },
    }),
  ]);
  revalidatePath("/users");
  return { ok: true, message: "Role deleted." };
}
