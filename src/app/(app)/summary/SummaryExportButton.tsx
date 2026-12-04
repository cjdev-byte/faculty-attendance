"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";

// Client wrapper for the existing export endpoint. The server still owns all
// filtering and workbook values; this only downloads the response and gives
// staff feedback while it is being generated.
export function SummaryExportButton({
  href,
  label = "Export to Excel",
  title = "Download the attendance summary as an Excel workbook",
  size = "sm",
}: {
  href: string;
  label?: string;
  title?: string;
  size?: "sm" | "md";
}) {
  const [exporting, setExporting] = useState(false);
  const inFlight = useRef(false);

  async function exportSummary() {
    if (inFlight.current) return;
    inFlight.current = true;
    setExporting(true);
    toast.dismiss("summary-export-error");
    toast.dismiss("summary-export-success");
    try {
      const response = await fetch(href, { cache: "no-store" });
      if (!response.ok) {
        let message = `Export failed (${response.status}). Please try again.`;
        try {
          const data = await response.json();
          if (typeof data?.error === "string" && data.error.trim()) message = data.error;
        } catch {
          // A non-JSON error page still deserves an understandable message.
        }
        throw new Error(message);
      }

      const disposition = response.headers.get("content-disposition") ?? "";
      const filenameMatch = disposition.match(/filename="([^"]+)"/i);
      const filename = filenameMatch?.[1] ?? "attendance-summary.xlsx";
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Give the browser a tick to start the download before releasing the URL.
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("Excel summary downloaded.", { id: "summary-export-success" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed. Please try again.", {
        id: "summary-export-error",
      });
    } finally {
      inFlight.current = false;
      setExporting(false);
    }
  }

  return (
    <button
      type="button"
      className={`btn btn-primary ${size === "md" ? "" : "btn-sm"}`}
      onClick={exportSummary}
      disabled={exporting}
      aria-busy={exporting}
      title={title}
    >
      {exporting ? <progress className="loading-spinner" aria-hidden /> : <FileSpreadsheet className="h-4 w-4" aria-hidden />}
      <span>{exporting ? "Preparing Excel…" : label}</span>
    </button>
  );
}
