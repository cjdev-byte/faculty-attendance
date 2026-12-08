import { describe, it, expect, vi, beforeEach } from "vitest";
import { GET } from "@/app/api/app-url/route";
import { getCurrentUser, type CurrentUser } from "@/lib/session";
import { getAppUrlInfo } from "@/lib/app-url";

vi.mock("@/lib/session", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/app-url", () => ({
  getAppUrlInfo: vi.fn(),
}));

const user: CurrentUser = {
  id: 1,
  name: "Dean User",
  username: "dean",
  active: true,
  mustChangePassword: false,
  roles: ["Dean"],
  permissions: ["settings.manage"],
};

describe("GET /api/app-url", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("rejects unauthenticated requests with JSON 401", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);

    const response = await GET(new Request("http://localhost:3000/api/app-url"));

    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(getAppUrlInfo).not.toHaveBeenCalled();
  });

  it("returns the resolved URL for an authenticated user", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(getAppUrlInfo).mockResolvedValue({
      url: "https://attendance.example.edu",
      source: "configured",
      localOnly: false,
    });

    const response = await GET(new Request("http://localhost:3000/api/app-url"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      url: "https://attendance.example.edu",
      source: "configured",
      localOnly: false,
    });
    expect(getAppUrlInfo).toHaveBeenCalledTimes(1);
  });

  it("passes request headers to the resolver", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(getAppUrlInfo).mockResolvedValue({
      url: "http://192.168.1.50:3000",
      source: "request",
      localOnly: false,
    });

    const request = new Request("http://localhost:3000/api/app-url", {
      headers: { host: "192.168.1.50:3000" },
    });
    await GET(request);

    expect(getAppUrlInfo).toHaveBeenCalledWith(request.headers);
  });

  it("marks the response as uncacheable and varies by host headers", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(user);
    vi.mocked(getAppUrlInfo).mockResolvedValue({
      url: "http://localhost:3000",
      source: "default",
      localOnly: true,
      warning: "Local only",
    });

    const response = await GET(new Request("http://localhost:3000/api/app-url"));

    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("vary")).toContain("Host");
    expect(response.headers.get("vary")).toContain("X-Forwarded-Host");
    expect(await response.json()).toMatchObject({ localOnly: true, warning: "Local only" });
  });
});
