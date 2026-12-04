import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  roleCount: vi.fn(async () => 1),
  roleFindUnique: vi.fn(async () => null),
  userFindUnique: vi.fn(async () => null),
  userCount: vi.fn(async () => 1),
  rolePermissionFindMany: vi.fn(async () => []),
  permissionFindMany: vi.fn(async () => []),
  userCreate: vi.fn(async () => ({ id: 7 })),
  userUpdate: vi.fn(async () => ({})),
  userRoleCreateMany: vi.fn(async () => ({ count: 1 })),
  userRoleDeleteMany: vi.fn(async () => ({ count: 1 })),
  roleCreate: vi.fn(async () => ({ id: 3 })),
  roleDelete: vi.fn(async () => ({})),
  rolePermissionCreateMany: vi.fn(async () => ({ count: 1 })),
  rolePermissionDeleteMany: vi.fn(async () => ({ count: 1 })),
  auditCreate: vi.fn(async () => ({})),
  transaction: vi.fn(),
}));

const actor = {
  id: 1,
  permissions: ["users.manage", "roles.manage", "faculty.view"],
};

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ assertPermission: vi.fn(async () => actor) }));
vi.mock("@/lib/auth", () => ({ hashPassword: vi.fn(async () => "hashed-password") }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    role: { count: mocks.roleCount, findUnique: mocks.roleFindUnique, create: mocks.roleCreate, delete: mocks.roleDelete },
    user: { findUnique: mocks.userFindUnique, count: mocks.userCount, create: mocks.userCreate, update: mocks.userUpdate },
    userRole: { createMany: mocks.userRoleCreateMany, deleteMany: mocks.userRoleDeleteMany },
    rolePermission: {
      findMany: mocks.rolePermissionFindMany,
      createMany: mocks.rolePermissionCreateMany,
      deleteMany: mocks.rolePermissionDeleteMany,
    },
    permission: { findMany: mocks.permissionFindMany },
    auditLog: { create: mocks.auditCreate },
    $transaction: mocks.transaction,
  },
}));

import {
  assignRoles,
  createUser,
  deleteRole,
  updateRolePermissions,
} from "@/app/(app)/users/actions";

const prismaMock = {
  user: { create: mocks.userCreate, update: mocks.userUpdate },
  userRole: { createMany: mocks.userRoleCreateMany, deleteMany: mocks.userRoleDeleteMany },
  role: { create: mocks.roleCreate, delete: mocks.roleDelete },
  rolePermission: { createMany: mocks.rolePermissionCreateMany, deleteMany: mocks.rolePermissionDeleteMany },
  auditLog: { create: mocks.auditCreate },
};

function form(entries: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    if (Array.isArray(value)) {
      for (const item of value) data.append(key, item);
    } else {
      data.set(key, value);
    }
  }
  return data;
}

describe("user and role mutation validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (arg: unknown) =>
      typeof arg === "function"
        ? (arg as (tx: typeof prismaMock) => Promise<unknown>)(prismaMock)
        : Promise.all(arg as Promise<unknown>[]),
    );
    mocks.roleCount.mockResolvedValue(1);
    mocks.roleFindUnique.mockResolvedValue(null);
    mocks.userFindUnique.mockResolvedValue(null);
    mocks.rolePermissionFindMany.mockResolvedValue([]);
    mocks.permissionFindMany.mockResolvedValue([]);
    mocks.userCreate.mockResolvedValue({ id: 7 });
    mocks.userRoleCreateMany.mockResolvedValue({ count: 1 });
  });

  it("rejects fractional and zero role ids without writing", async () => {
    const result = await createUser(
      form({ name: "Test", username: "test", password: "password-123", roleIds: ["1.5", "0"] }),
    );

    expect(result.ok).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.userCreate).not.toHaveBeenCalled();
  });

  it("rejects unknown role ids without creating a user", async () => {
    mocks.roleCount.mockResolvedValue(0);

    const result = await createUser(
      form({ name: "Test", username: "test", password: "password-123", roleIds: ["999"] }),
    );

    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/roles were not found/);
    expect(mocks.userCreate).not.toHaveBeenCalled();
  });

  it("rolls back user creation when role assignment fails", async () => {
    mocks.userRoleCreateMany.mockRejectedValueOnce(new Error("FK failed"));

    await expect(
      createUser(form({ name: "Test", username: "test", password: "password-123", roleIds: ["1"] })),
    ).rejects.toThrow("FK failed");

    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });

  it("rejects an invalid target user id in assignRoles", async () => {
    const result = await assignRoles(form({ userId: "not-a-number", roleIds: ["1"] }));

    expect(result.ok).toBe(false);
    expect(result.message).toBe("User not found.");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects an invalid role id in updateRolePermissions", async () => {
    const result = await updateRolePermissions(form({ roleId: "-2", permissionIds: ["1"] }));

    expect(result.ok).toBe(false);
    expect(result.message).toBe("Role not found.");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects an invalid role id in deleteRole", async () => {
    const result = await deleteRole(form({ roleId: "1.25" }));

    expect(result.ok).toBe(false);
    expect(result.message).toBe("Role not found.");
    expect(mocks.roleFindUnique).not.toHaveBeenCalled();
  });
});
