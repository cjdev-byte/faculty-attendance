"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Copy, Download, RefreshCw, Check, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

export interface QRCodePanelProps {
  url: string;
  warning?: string;
  className?: string;
}

interface AppUrlResponse {
  url?: unknown;
  warning?: unknown;
}

const LOCAL_ONLY_WARNING =
  "This link only works on this computer. To share it on the school LAN, set a trusted application URL in Settings.";

function isLoopbackUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

async function copyText(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  // Clipboard API is unavailable on plain-HTTP LAN origins. Fall back to the
  // legacy selection copy so sharing still works inside the school network.
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    if (!document.execCommand("copy")) {
      throw new Error("Copy command was rejected.");
    }
  } finally {
    document.body.removeChild(textarea);
  }
}

export function QRCodePanel({ url, warning, className }: QRCodePanelProps) {
  const [refreshedUrl, setRefreshedUrl] = useState<string | null>(null);
  const currentUrl = refreshedUrl ?? url;
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const qrRef = useRef<HTMLDivElement>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
  }, []);

  const flash = useCallback((message: string) => {
    setNotice(message);
    setCopied(message === "Link copied to clipboard.");
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => {
      setNotice(null);
      setCopied(false);
    }, 2500);
  }, []);

  const handleCopy = useCallback(async () => {
    setError(null);
    try {
      await copyText(currentUrl);
      flash("Link copied to clipboard.");
    } catch {
      setError("Failed to copy link. Please copy it manually.");
    }
  }, [currentUrl, flash]);

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    setError(null);
    try {
      const response = await fetch("/api/app-url", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }

      const data = (await response.json()) as AppUrlResponse;
      if (typeof data.url !== "string" || !data.url) {
        throw new Error("The server did not return a usable URL.");
      }

      setRefreshedUrl(data.url);
      flash("Share link refreshed.");
    } catch {
      setError("Could not refresh the link. Check your connection and try again.");
    } finally {
      setRefreshing(false);
    }
  }, [flash, refreshing]);

  const handleDownload = useCallback(() => {
    if (downloading) return;
    setDownloading(true);
    setError(null);

    try {
      const canvas = qrRef.current?.querySelector("canvas");
      if (!canvas) {
        throw new Error("QR code canvas not found");
      }

      const dataUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `faculty-attendance-qr-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      setError("Failed to download QR code. Please try again.");
    } finally {
      setDownloading(false);
    }
  }, [downloading]);

  const localOnly = isLoopbackUrl(currentUrl);
  // The parent-supplied warning describes the initial URL only. After a
  // refresh, rely on the refreshed URL so a stale warning is not shown.
  const infoMessage =
    (refreshedUrl === null ? warning : undefined) ??
    (localOnly ? LOCAL_ONLY_WARNING : undefined);

  return (
    <div className={cn("card w-full max-w-sm", className)}>
      <div className="flex items-center justify-between mb-4">
        <h3 className="section-title">Share Application</h3>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="btn btn-ghost btn-sm p-1.5"
          aria-label="Refresh QR code"
          aria-busy={refreshing}
          title="Refresh the share link"
        >
          <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
        </button>
      </div>

      {error && (
        <div className="alert alert-error mb-3 text-xs" role="alert">
          {error}
        </div>
      )}

      {!error && infoMessage ? (
        <div
          role="note"
          className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800"
        >
          {infoMessage}
        </div>
      ) : null}

      <p role="status" aria-live="polite" className="visually-hidden">
        {notice ?? ""}
      </p>

      <div className="space-y-3">
        <div ref={qrRef} className="flex justify-center">
          <QRCodeCanvas
            value={currentUrl}
            size={200}
            level="M"
            includeMargin={true}
            bgColor="#ffffff"
            fgColor="#142b4a"
          />
        </div>

        <div className="space-y-2">
          <label className="label text-xs" htmlFor="qr-app-url">
            Application URL
          </label>
          <div className="flex gap-2">
            <input
              id="qr-app-url"
              type="text"
              readOnly
              value={currentUrl}
              className="input flex-1 text-xs bg-slate-50 cursor-default"
              aria-label="Application URL"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="btn btn-ghost btn-sm px-3"
              aria-label={copied ? "Copied to clipboard" : "Copy link to clipboard"}
              title={copied ? "Copied!" : "Copy link"}
            >
              {copied ? (
                <Check className="h-4 w-4 text-green-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="btn btn-primary flex-1 justify-center gap-2"
            aria-label="Download QR code as PNG"
            aria-busy={downloading}
          >
            {downloading ? (
              <>
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                    fill="none"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                Downloading...
              </>
            ) : (
              <>
                <Download className="h-4 w-4" />
                Download PNG
              </>
            )}
          </button>
          <a
            href={currentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost flex-1 justify-center gap-2"
            aria-label="Open application in new tab"
          >
            <ExternalLink className="h-4 w-4" />
            Open App
          </a>
        </div>
      </div>
    </div>
  );
}
