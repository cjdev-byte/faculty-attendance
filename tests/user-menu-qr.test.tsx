// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UserMenu } from "@/components/ui/UserMenu";

vi.mock("@/app/login/actions", () => ({
  logoutAction: vi.fn(),
}));

vi.mock("qrcode.react", () => ({
  QRCodeCanvas: ({ value }: { value: string }) => (
    <canvas data-testid="qr-canvas" data-value={value} />
  ),
}));

const LAN_URL = "http://192.168.1.50:3000";

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("UserMenu QR modal", () => {
  let showModal: ReturnType<typeof vi.fn>;
  let closeDialog: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true;
    });
    closeDialog = vi.fn(function (this: HTMLDialogElement) {
      this.open = false;
    });
    HTMLDialogElement.prototype.showModal = showModal as unknown as () => void;
    HTMLDialogElement.prototype.close = closeDialog as unknown as () => void;

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ url: LAN_URL })));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function openShareModal() {
    const user = userEvent.setup();
    render(<UserMenu user={{ name: "Dean User" }} />);

    await user.click(screen.getByRole("button", { name: "User account menu" }));
    await user.click(screen.getByRole("menuitem", { name: /Share App/i }));

    await waitFor(() => expect(showModal).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect((screen.getByLabelText("Application URL") as HTMLInputElement).value).toBe(LAN_URL),
    );
    return user;
  }

  it("opens the share dialog and loads the current URL", async () => {
    await openShareModal();

    expect(fetch).toHaveBeenCalledWith("/api/app-url", { cache: "no-store" });
    expect(screen.getByTestId("qr-canvas").getAttribute("data-value")).toBe(LAN_URL);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("closes the dialog from the close button", async () => {
    const user = await openShareModal();

    await user.click(screen.getByRole("button", { name: "Close QR code panel" }));

    expect(closeDialog).toHaveBeenCalledTimes(1);
  });

  it("closes the dialog on Escape", async () => {
    await openShareModal();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(closeDialog).toHaveBeenCalled();
  });

  it("shows a warning when the URL cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const user = userEvent.setup();
    render(<UserMenu user={{ name: "Dean User" }} />);
    await user.click(screen.getByRole("button", { name: "User account menu" }));
    await user.click(screen.getByRole("menuitem", { name: /Share App/i }));

    await waitFor(() => expect(showModal).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByRole("note").textContent).toMatch(/could not load the current share link/i),
    );
    expect((screen.getByLabelText("Application URL") as HTMLInputElement).value).toBe(
      "http://localhost:3000",
    );
  });
});
