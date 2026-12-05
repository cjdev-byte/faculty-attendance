"use client";

import { Printer } from "lucide-react";
import { printPreservingScroll } from "@/lib/print";

// Print actions. The default variant is the fixed, slightly translucent action
// bar used on long print previews: it stays reachable, is hidden while printing,
// and the page reserves bottom padding so it never covers the last row.
// The inline variant is a normal toolbar button for compact controls.
export function PrintButton({
  label = "Print",
  title,
  variant = "floating",
}: {
  label?: string;
  title?: string;
  variant?: "floating" | "inline";
}) {
  const button = (
    <button
      type="button"
      title={title ?? label}
      aria-label={title ?? label}
      className="btn btn-primary"
      onClick={() => printPreservingScroll()}
    >
      <Printer className="h-4 w-4" aria-hidden />
      <span>{label}</span>
    </button>
  );

  if (variant === "inline") return button;

  return (
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center pb-[max(0.75rem,env(safe-area-inset-bottom))] print:hidden">
      <div className="pointer-events-auto">{button}</div>
    </div>
  );
}
