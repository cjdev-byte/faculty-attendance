import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFindUnique, mockUserUpdate, mockAuditCreate, mockTransaction } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockUserUpdate: vi.fn(async () => ({})),
  mockAuditCreate: vi.fn(async () => ({})),
  mockTransaction: vi.fn(async (operations: unknown[]) => Promise.all(operations)),
}));

const actor = {
  id: 1,
  name: "Manager",
  username: "manager",
  active: true,
  mustChangePassword: false,
  roles: ["Manager"],
  permissions: ["users.manage", "faculty.view"],
};

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/session", () => ({ assertPermission: vi.fn(async () => actor) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mockFindUnique, update: mockUserUpdate },
    rolePermission: { findMany: vi.fn(async () => []) },
    auditLog: { create: mockAuditCreate },
    $transaction: mockTransaction,
  },
}));
vi.mock("@/lib/auth", () => ({ hashPassword: vi.fn(async () => "hashed-password") }));
vi.mock("@/lib/audit", () => ({ writeAudit: vi.fn(async () => {}) }));

import { resetPassword } from "@/app/(app)/users/actions";

function targetWith(permissions: string[]) {
  return {
    id: 9,
    userRoles: [
      {
        role: {
          rolePermissions: permissions.map((name) => ({ permission: { name } })),
        },
      },
    ],
  };
}

function form(): FormData {
  const data = new FormData();
  data.set("userId", "9");
  data.set("password", "new-password");
  return data;
}

describe("reset password privilege ceiling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindUnique.mockImplementation(async () => targetWith(["faculty.view"]));
    mockUserUpdate.mockImplementation(async () => ({}));
  });

  it("refuses to reset a higher-privilege user and writes nothing", async () => {
    mockFindUnique.mockResolvedValueOnce(targetWith(["faculty.view", "system.reset"]));

    const result = await resetPassword(form());

    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/system\.reset/);
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it("resets a user whose permissions are a subset of the actor's", async () => {
    const result = await resetPassword(form());

    expect(result.ok).toBe(true);
    expect(mockUserUpdate).toHaveBeenCalledWith({
      where: { id: 9 },
      data: { passwordHash: "hashed-password", mustChangePassword: true },
    });
    expect(mockTransaction).toHaveBeenCalledOnce();
    expect(mockAuditCreate).toHaveBeenCalledWith({
      data: {
        userId: 1,
        action: "user.reset_password",
        details: "Reset password for user #9",
      },
    });
  });
});
