// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QRCodePanel } from "@/components/ui/QRCodePanel";

vi.mock("qrcode.react", () => ({
  QRCodeCanvas: ({ value }: { value: string }) => (
    <canvas data-testid="qr-canvas" data-value={value} />
  ),
}));

const LAN_URL = "http://192.168.1.50:3000";
const REMOTE_URL = "https://attendance.example.edu";

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("QRCodePanel", () => {
  let anchorClick: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    HTMLCanvasElement.prototype.toDataURL = vi.fn(
      () => "data:image/png;base64,AAAA",
    ) as unknown as typeof HTMLCanvasElement.prototype.toDataURL;
    anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders the QR code, URL field, and Open App link", () => {
    render(<QRCodePanel url={LAN_URL} />);

    expect(screen.getByTestId("qr-canvas").getAttribute("data-value")).toBe(LAN_URL);
    expect((screen.getByLabelText("Application URL") as HTMLInputElement).value).toBe(LAN_URL);
    expect(
      screen.getByRole("link", { name: "Open application in new tab" }).getAttribute("href"),
    ).toBe(LAN_URL);
  });

  it("warns when the share link points at this computer only", () => {
    render(<QRCodePanel url="http://localhost:3000" />);

    expect(screen.getByRole("note").textContent).toMatch(/only works on this computer/i);
  });

  it("does not warn for a LAN address", () => {
    render(<QRCodePanel url={LAN_URL} />);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("shows a server-provided warning", () => {
    render(<QRCodePanel url={LAN_URL} warning="Host not trusted." />);
    expect(screen.getByRole("note").textContent).toBe("Host not trusted.");
  });

  it("copies the current link and confirms success", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    render(<QRCodePanel url={LAN_URL} />);

    await user.click(screen.getByRole("button", { name: "Copy link to clipboard" }));

    expect(writeText).toHaveBeenCalledWith(LAN_URL);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Copied to clipboard" })).toBeTruthy(),
    );
    expect(screen.getByRole("status").textContent).toMatch(/copied/i);
  });

  it("shows an error when copying fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(new Error("denied"));
    render(<QRCodePanel url={LAN_URL} />);

    await user.click(screen.getByRole("button", { name: "Copy link to clipboard" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/failed to copy/i));
  });

  it("downloads the QR canvas as a PNG", async () => {
    const user = userEvent.setup();
    render(<QRCodePanel url={LAN_URL} />);

    await user.click(screen.getByRole("button", { name: "Download QR code as PNG" }));

    expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledWith("image/png");
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("refreshes the URL through the API without reloading the page", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ url: REMOTE_URL }));
    vi.stubGlobal("fetch", fetchMock);

    render(<QRCodePanel url="http://localhost:3000" />);
    expect(screen.getByRole("note")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Refresh QR code" }));

    await waitFor(() =>
      expect((screen.getByLabelText("Application URL") as HTMLInputElement).value).toBe(REMOTE_URL),
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/app-url", { cache: "no-store" });
    expect(screen.getByTestId("qr-canvas").getAttribute("data-value")).toBe(REMOTE_URL);
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/refreshed/i);
  });

  it("keeps the current URL and shows an error when refresh fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 500)));

    render(<QRCodePanel url={LAN_URL} />);
    await user.click(screen.getByRole("button", { name: "Refresh QR code" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toMatch(/could not refresh/i),
    );
    expect((screen.getByLabelText("Application URL") as HTMLInputElement).value).toBe(LAN_URL);
  });

  it("rejects a response without a usable URL", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ url: "" })));

    render(<QRCodePanel url={LAN_URL} />);
    await user.click(screen.getByRole("button", { name: "Refresh QR code" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toMatch(/could not refresh/i),
    );
  });

  it("handles a network failure during refresh", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    render(<QRCodePanel url={LAN_URL} />);
    await user.click(screen.getByRole("button", { name: "Refresh QR code" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toMatch(/could not refresh/i),
    );
  });
});
