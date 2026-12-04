"use client";

import { ReactNode } from "react";
import { Modal } from "@/app/(app)/Modal";
import { IconButton } from "./IconButton";
import { X } from "lucide-react";

export type ActionModalStatus = {
  message: ReactNode;
  tone?: "success" | "error";
};

/**
 * ActionModal
 * Standardizes modal dialog headers, descriptions, close buttons, and an
 * optional single inline status region for asynchronous work inside a dialog.
 */
export function ActionModal({
  open,
  onClose,
  title,
  description,
  children,
  status,
  maxWidth = "max-w-lg",
  dismissible = true,
  closeLabel = "Close dialog",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  status?: ActionModalStatus | null;
  maxWidth?: string;
  dismissible?: boolean;
  closeLabel?: string;
}) {
  const titleId = `modal-title-${title.toLowerCase().replace(/[^a-z0-9]/g, "-")}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      dismissible={dismissible}
      className={`max-h-[85dvh] overflow-x-hidden overflow-y-auto p-0 ${maxWidth}`}
    >
      <div className="flex items-start justify-between border-b border-line px-5 py-4 bg-slate-50/70">
        <div>
          <h2 id={titleId} className="text-base font-semibold text-navy">
            {title}
          </h2>
          {description ? (
            <p className="mt-1 text-xs text-muted">{description}</p>
          ) : null}
        </div>
        <IconButton
          icon={X}
          label={closeLabel}
          tooltip="Close (Esc)"
          variant="ghost"
          size="sm"
          onClick={onClose}
          className="-mr-1.5 -mt-1 text-muted hover:text-navy"
        />
      </div>
      <div className="p-5">
        {children}
        {status ? (
          <p
            role={status.tone === "error" ? "alert" : "status"}
            className={
              "mt-3 status-inline " +
              (status.tone === "error" ? "status-inline-error" : "status-inline-success")
            }
          >
            {status.message}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
