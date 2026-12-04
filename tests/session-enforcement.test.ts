import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCookieGet, mockFindUnique, mockRedirect } = vi.hoisted(() => ({
  mockCookieGet: vi.fn(),
  mockFindUnique: vi.fn(),
  mockRedirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

const SECRET = "a-strong-random-session-secret-for-tests";
const CURRENT_PASSWORD_HASH = "current-password-hash";

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: mockCookieGet,
    set: vi.fn(),
    delete: vi.fn(),
  })),
}));
vi.mock("next/navigation", () => ({ redirect: mockRedirect }));
vi.mock("@/lib/session-secret", () => ({ resolveSessionSecret: vi.fn(() => SECRET) }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mockFindUnique } } }));

import {
  assertPermission,
  getCurrentUser,
  getPasswordChangeUser,
  requireUser,
} from "@/lib/session";

function passwordVersion(passwordHash: string): string {
  return crypto.createHash("sha256").update(passwordHash).digest("base64url").slice(0, 24);
}

function signedToken(userId: number, passwordHash = CURRENT_PASSWORD_HASH): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: userId,
      exp: Date.now() + 60_000,
      pv: passwordVersion(passwordHash),
    }),
  ).toString("base64url");
  const signature = crypto.createHmac("sha256", SECRET).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function dbUser(mustChangePassword: boolean, passwordHash = CURRENT_PASSWORD_HASH) {
  return {
    id: 7,
    name: "Test User",
    username: "tester",
    active: true,
    mustChangePassword,
    passwordHash,
    userRoles: [
      {
        role: {
          name: "Test Role",
          rolePermissions: [{ permission: { name: "schedule.import" } }],
        },
      },
    ],
  };
}

describe("session password-change enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieGet.mockImplementation(() => ({ value: signedToken(7) }));
    mockFindUnique.mockImplementation(async () => dbUser(false));
  });

  it("hides the app session until the temporary password is changed", async () => {
    mockFindUnique.mockImplementation(async () => dbUser(true));
    expect(await getCurrentUser()).toBeNull();
    expect(await getPasswordChangeUser()).toMatchObject({
      id: 7,
      mustChangePassword: true,
    });
  });

  it("allows normal sessions and preserves their permissions", async () => {
    const user = await getCurrentUser();
    expect(user).toMatchObject({ id: 7, mustChangePassword: false });
    expect(user?.permissions).toContain("schedule.import");
  });

  it("rejects sessions issued before a password hash changed", async () => {
    mockCookieGet.mockImplementation(() => ({ value: signedToken(7, "old-password-hash") }));

    expect(await getCurrentUser()).toBeNull();
    expect(await getPasswordChangeUser()).toBeNull();
  });

  it("blocks server actions with the actionable message before checking permission", async () => {
    mockFindUnique.mockResolvedValueOnce(dbUser(true));
    await expect(assertPermission("schedule.import")).rejects.toThrow(/temporary password/i);
  });

  it("redirects protected pages to the change-password screen", async () => {
    mockFindUnique.mockResolvedValueOnce(dbUser(true));
    await expect(requireUser()).rejects.toThrow("REDIRECT:/change-password");
    expect(mockRedirect).toHaveBeenCalledWith("/change-password");
  });
});
