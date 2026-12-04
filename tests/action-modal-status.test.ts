import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActionModal } from "@/components/ui/ActionModal";
import { TooltipProvider } from "@/components/ui/tooltip";

type TestModalProps = Omit<ComponentProps<typeof ActionModal>, "children"> & {
  status?: ComponentProps<typeof ActionModal>["status"];
};

function TestModal(props: TestModalProps) {
  const modalProps = {
    ...props,
    children: createElement("div", null, "Dialog body"),
  };
  return createElement(ActionModal, modalProps);
}

function render(status?: { message: string; tone?: "success" | "error" }) {
  return renderToStaticMarkup(
    createElement(
      TooltipProvider,
      null,
      createElement(TestModal, {
        open: false,
        onClose: () => {},
        title: "Status test",
        status,
      }),
    ),
  );
}

describe("ActionModal inline status", () => {
  it("renders success inside the dialog as a status region", () => {
    const html = render({ message: "Saved signatories.", tone: "success" });

    expect(html).toContain('role="status"');
    expect(html).toContain("status-inline-success");
    expect(html).toContain("Saved signatories.");
    expect(html).toContain("Dialog body");
  });

  it("renders failure inside the dialog as an alert region", () => {
    const html = render({ message: "Could not save.", tone: "error" });

    expect(html).toContain('role="alert"');
    expect(html).toContain("status-inline-error");
    expect(html).toContain("Could not save.");
  });

  it("does not add an empty live region when there is no status", () => {
    const html = render();

    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('role="alert"');
  });
});
