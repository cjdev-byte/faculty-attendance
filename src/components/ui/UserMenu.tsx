"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { LogOut, ChevronDown, User } from "lucide-react";
import { logoutAction } from "@/app/login/actions";
import {
  shouldRestoreMenuTriggerFocus,
  type MenuCloseReason,
} from "@/lib/menu-dismiss";

export function UserMenu({ user }: { user: { name: string } }) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const initials = user.name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const close = useCallback((reason: MenuCloseReason = "keyboard") => {
    setIsOpen(false);
    setActiveIndex(-1);
    // Only keyboard dismissal and item activation return focus to the trigger.
    // Restoring it after a pointer press elsewhere would scroll the sticky
    // header into view, yanking the page to the top of whatever the user clicked.
    if (shouldRestoreMenuTriggerFocus(reason)) triggerRef.current?.focus();
  }, []);

  const toggle = useCallback(() => setIsOpen((prev) => !prev), []);

  useEffect(() => {
    // Only listen while the menu is open: a closed menu has nothing to dismiss,
    // and this handler must never run (or move focus) on ordinary clicks.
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
          className="absolute right-0 mt-1.5 w-40 bg-white border border-[#1E3A5F]/30 rounded-md shadow-xl p-1 text-[#14284B]"
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={onMenuKeyDown}
        >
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
    </div>
  );
}
