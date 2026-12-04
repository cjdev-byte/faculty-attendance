import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockCreate } = vi.hoisted(() => ({
  mockCreate: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    auditLog: { create: mockCreate },
  },
}));

import { writeAudit } from "@/lib/audit";

describe("writeAudit", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it("returns true and writes the row on success", async () => {
    mockCreate.mockResolvedValueOnce({ id: 1 });

    await expect(writeAudit(7, "settings.update", "Changed header")).resolves.toBe(true);
    expect(mockCreate).toHaveBeenCalledWith({
      data: { userId: 7, action: "settings.update", details: "Changed header" },
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("logs and returns false instead of throwing when the audit write fails", async () => {
    const failure = new Error("database unavailable");
    mockCreate.mockRejectedValueOnce(failure);

    await expect(writeAudit(7, "settings.update")).resolves.toBe(false);
    expect(consoleError).toHaveBeenCalledWith(
      "[audit] Failed to write audit log:",
      expect.objectContaining({ userId: 7, action: "settings.update", error: failure }),
    );
  });
});
