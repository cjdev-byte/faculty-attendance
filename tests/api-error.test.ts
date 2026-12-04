import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  UserFacingError,
  publicApiError,
  withApiErrorHandling,
} from "@/lib/api-error";

describe("API error sanitization", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it("returns deliberate client-facing validation messages", () => {
    expect(publicApiError(new UserFacingError("Choose a valid term."), "Request failed.")).toBe(
      "Choose a valid term.",
    );
  });

  it("hides internal error text and logs it server-side", () => {
    const message = publicApiError(
      new Error("cannot open /srv/secret/database.sqlite"),
      "Could not save changes.",
    );

    expect(message).toBe("Could not save changes.");
    expect(message).not.toContain("/srv/secret");
    expect(consoleError).toHaveBeenCalled();
  });

  it("wraps unexpected route failures in a generic 500 response", async () => {
    const handler = withApiErrorHandling(async () => {
      throw new Error("Prisma query leaked on port 5432");
    }, "Safe fallback.");

    const response = await handler();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Safe fallback." });
  });
});
