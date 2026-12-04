import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetLoginFailures } from "@/lib/login-security";

const {
  mockHeadersGet,
  mockFindUnique,
  mockVerifyPassword,
  mockCreateSessionCookie,
  mockWriteAudit,
  mockRedirect,
} = vi.hoisted(() => ({
  mockHeadersGet: vi.fn(),
  mockFindUnique: vi.fn(),
  mockVerifyPassword: vi.fn(),
  mockCreateSessionCookie: vi.fn(async () => {}),
  mockWriteAudit: vi.fn(async () => {}),
  mockRedirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => ({ get: mockHeadersGet })),
}));
vi.mock("next/navigation", () => ({ redirect: mockRedirect }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mockFindUnique } } }));
vi.mock("@/lib/auth", () => ({
  verifyPassword: mockVerifyPassword,
  hashPassword: vi.fn(async () => "new-hash"),
}));
vi.mock("@/lib/session", () => ({
  createSessionCookie: mockCreateSessionCookie,
  destroySession: vi.fn(async () => {}),
  getPasswordChangeUser: vi.fn(async () => null),
}));
vi.mock("@/lib/audit", () => ({ writeAudit: mockWriteAudit }));

import { loginAction } from "@/app/login/actions";

const user = {
  id: 4,
  username: "registrar",
  passwordHash: "stored-hash",
  active: true,
  mustChangePassword: false,
};

function form(): FormData {
  const data = new FormData();
  data.set("username", "registrar");
  data.set("password", "wrong-password");
  return data;
}

describe("login server action hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLoginFailures();
    vi.stubEnv("LOGIN_MAX_ATTEMPTS", "2");
    vi.stubEnv("LOGIN_WINDOW_MS", "60000");
    vi.stubEnv("LOGIN_LOCKOUT_MS", "60000");
    mockHeadersGet.mockImplementation((name: string) =>
      name === "x-forwarded-for" ? "203.0.113.10" : null,
    );
    mockFindUnique.mockResolvedValue(user);
    mockVerifyPassword.mockResolvedValue(false);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("binds a successful session to the current password hash", async () => {
    mockVerifyPassword.mockResolvedValue(true);

    await expect(loginAction({}, form())).rejects.toThrow("REDIRECT:/dashboard");
    expect(mockCreateSessionCookie).toHaveBeenCalledWith(user.id, user.passwordHash);
  });

  it("audits failed attempts for a known account", async () => {
    await loginAction({}, form());

    expect(mockWriteAudit).toHaveBeenCalledWith(
      user.id,
      "login.failed",
      expect.stringContaining("203.0.113.10"),
    );
  });

  it("throttles before another password check after the failure ceiling", async () => {
    await loginAction({}, form());
    await loginAction({}, form());
    const result = await loginAction({}, form());

    expect(result.error).toMatch(/too many failed sign-in attempts/i);
    expect(mockVerifyPassword).toHaveBeenCalledTimes(2);
  });
});
