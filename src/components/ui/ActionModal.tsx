"use client";

import { ReactNode } from "react";
import { Modal } from "@/app/(app)/Modal";
import { IconButton } from "./IconButton";
import { X } from "lucide-react";

/**
 * ActionModal
 * Standardizes modal dialog headers, descriptions, and close buttons
 * on top of the native HTML <dialog> wrapper.
 */
export function ActionModal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = "max-w-lg",
  dismissible = true,
  closeLabel = "Close dialog",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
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
      className={`p-0 overflow-hidden ${maxWidth}`}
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
      <div className="p-5">{children}</div>
    </Modal>
  );
}
