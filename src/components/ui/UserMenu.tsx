"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { LogOut, ChevronDown, User, Share2, X } from "lucide-react";
import { logoutAction } from "@/app/login/actions";
import { QRCodePanel } from "@/components/ui/QRCodePanel";
import {
  shouldRestoreMenuTriggerFocus,
  type MenuCloseReason,
} from "@/lib/menu-dismiss";

export function UserMenu({ user }: { user: { name: string } }) {
  const [isOpen, setIsOpen] = useState(false);
  const [qrUrl, setQrUrl] = useState<string>("http://localhost:3000");
  const [qrWarning, setQrWarning] = useState<string | undefined>(undefined);
  const [loadingQr, setLoadingQr] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDialogElement>(null);
  const previousActiveElement = useRef<HTMLElement | null>(null);

  const initials = user.name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const close = useCallback((reason: MenuCloseReason = "keyboard") => {
    setIsOpen(false);
    setActiveIndex(-1);
    if (shouldRestoreMenuTriggerFocus(reason)) triggerRef.current?.focus();
  }, []);

  const fetchQrUrl = useCallback(async () => {
    setLoadingQr(true);
    try {
      const res = await fetch("/api/app-url", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setQrUrl(typeof data.url === "string" && data.url ? data.url : "http://localhost:3000");
        setQrWarning(typeof data.warning === "string" ? data.warning : undefined);
      } else {
        setQrUrl("http://localhost:3000");
        setQrWarning("Could not load the current share link. Showing the local address.");
      }
    } catch {
      setQrUrl("http://localhost:3000");
      setQrWarning("Could not load the current share link. Showing the local address.");
    } finally {
      setLoadingQr(false);
    }
  }, []);

  const openQrModal = useCallback(async () => {
    close();
    previousActiveElement.current = document.activeElement as HTMLElement;
    await fetchQrUrl();
    setTimeout(() => modalRef.current?.showModal(), 0);
  }, [close, fetchQrUrl]);

  const closeQrModal = useCallback(() => {
    modalRef.current?.close();
    previousActiveElement.current?.focus();
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        close("pointer-outside");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen, close]);

  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, close]);

  useEffect(() => {
    if (!isOpen) return;
    const items = containerRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (items?.length) {
      setActiveIndex(0);
      items[0].focus();
    }
  }, [isOpen]);

  const setIndex = useCallback((index: number) => {
    const items = containerRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (!items?.length) return;
    const len = items.length;
    const next = ((index % len) + len) % len;
    setActiveIndex(next);
    items[next].focus();
  }, []);

  const onMenuKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const items = containerRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
      if (!items?.length) return;
      const len = items.length;
      const key = event.key;

      if (key === "ArrowDown" || key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        setIndex(activeIndex + (key === "ArrowDown" ? 1 : -1));
        return;
      }
      if (key === "Home") {
        event.preventDefault();
        event.stopPropagation();
        setIndex(0);
        return;
      }
      if (key === "End") {
        event.preventDefault();
        event.stopPropagation();
        setIndex(len - 1);
        return;
      }
      if (key === "Enter" || key === " ") {
        event.stopPropagation();
        return;
      }
      if (key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
    },
    [activeIndex, close, setIndex]
  );

  const handleModalKeyDown = useCallback((event: ReactKeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeQrModal();
    }
  }, [closeQrModal]);

  return (
    <div ref={containerRef} className="relative inline-block" onMouseDown={(e) => e.stopPropagation()}>
      <button
        ref={triggerRef}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setIsOpen((prev) => !prev);
          }
          if (e.key === "Escape") close();
        }}
        className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-white/10 text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 transition-colors"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="User account menu"
        aria-controls="user-menu"
      >
        <span className="flex items-center justify-center w-6 h-6 rounded-full bg-white text-[#14284B]">
          {initials || (
            <User className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
        </span>
        <span className="text-xs sm:text-sm truncate max-w-[12rem]">{user.name}</span>
        <ChevronDown className="w-3 h-3 shrink-0 text-slate-300" />
      </button>
      {isOpen && (
        <div
          id="user-menu"
          role="menu"
          className="absolute right-0 mt-1.5 w-48 bg-white border border-[#1E3A5F]/30 rounded-md shadow-xl p-1 text-[#14284B]"
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={onMenuKeyDown}
        >
          <button
            type="button"
            onClick={openQrModal}
            role="menuitem"
            tabIndex={-1}
            className="flex w-full items-center gap-2 px-3 py-2 text-sm text-[#14284B] hover:bg-slate-50 block"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            Share App (QR Code)
          </button>
          <form action={logoutAction}>
            <button
              type="submit"
              role="menuitem"
              tabIndex={-1}
              className="flex w-full items-center gap-2 px-3 py-2 text-sm text-[#14284B] hover:bg-slate-50 block"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              Sign out
            </button>
          </form>
        </div>
      )}

      <dialog
        ref={modalRef}
        className="modal"
        onKeyDown={handleModalKeyDown}
        onClose={closeQrModal}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="section-title">Share Application</h3>
          <button
            type="button"
            onClick={closeQrModal}
            className="btn btn-ghost btn-sm p-1.5"
            aria-label="Close QR code panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {loadingQr ? (
          <div className="flex justify-center py-8">
            <progress className="loading-spinner" aria-label="Loading QR code" />
          </div>
        ) : (
          <QRCodePanel
            url={qrUrl}
            warning={qrWarning}
          />
        )}
      </dialog>
    </div>
  );
}