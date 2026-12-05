"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Menu as MenuIcon,
  X as XIcon,
} from "lucide-react";
import {
  shouldRestoreMenuTriggerFocus,
  type MenuCloseReason,
} from "@/lib/menu-dismiss";

export type NavLink = {
  href: string;
  label: string;
  icon?: React.ReactNode;
};

export type NavItem = NavLink & {
  group?: string;
  dropdown?: NavLink[];
};

function matches(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

const TAB_BASE =
  "nav-tab h-9 px-3 shrink-0 whitespace-nowrap text-[13px] font-semibold transition-colors duration-150 inline-flex items-center justify-center cursor-pointer relative z-10 gap-1.5 min-w-0 max-w-[160px] overflow-hidden text-ellipsis";
const INACTIVE_CLASSES = "text-[#D6E0EE] hover:bg-white/10 hover:text-white";
const ACTIVE_CLASSES = "bg-[var(--page-bg)] text-[#14284B]";

function Tab({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      scroll={false}
      role="tab"
      aria-current={active ? "page" : undefined}
      className={`${TAB_BASE} ${
        active ? ACTIVE_CLASSES : INACTIVE_CLASSES
      }`}
    >
      {item.icon && <span aria-hidden="true">{item.icon}</span>}
      <span className="min-w-0 overflow-hidden whitespace-nowrap text-ellipsis block">{item.label}</span>
    </Link>
  );
}

function AdminDropdown({ item, pathname, active }: { item: NavItem; pathname: string; active: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const typeaheadRef = useRef({ buffer: "", timer: null as ReturnType<typeof setTimeout> | null });
  const visibleItems = item.dropdown ?? [];
  const router = useRouter();

  const close = useCallback((reason: MenuCloseReason = "keyboard") => {
    setIsOpen(false);
    setActiveIndex(-1);
    // Pointer presses elsewhere already decided where focus goes. Only keyboard
    // dismissal and item activation may pull focus back to this header trigger;
    // doing it on every outside click scrolled the page to the top.
    if (shouldRestoreMenuTriggerFocus(reason)) triggerRef.current?.focus();
  }, []);

  const toggle = useCallback(() => setIsOpen((prev) => !prev), []);

  useEffect(() => {
    // Attach the outside-click listener only while the menu is open so a closed
    // menu can never react to (or move focus on) an unrelated click.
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

  const activate = useCallback((href: string) => {
    router.push(href, { scroll: false });
    close("action");
  }, [router, close]);

  const setIndex = useCallback((index: number) => {
    const items = containerRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
    if (!items?.length) return;
    const len = items.length;
    const next = ((index % len) + len) % len;
    setActiveIndex(next);
    items[next].focus();
  }, []);

  const onMenuKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const items = containerRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
      if (!items?.length) return;
      const len = items.length;
      const key = event.key;

      if (key === "ArrowDown") {
        event.preventDefault();
        event.stopPropagation();
        setIndex(activeIndex + 1);
        return;
      }
      if (key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        setIndex(activeIndex - 1);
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
        event.preventDefault();
        event.stopPropagation();
        const current = items[activeIndex >= 0 ? activeIndex : 0];
        const href = current.getAttribute("data-href");
        if (href) activate(href);
        return;
      }
      if (key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }

      if (key.length === 1 && /[a-z0-9]/i.test(key)) {
        event.preventDefault();
        event.stopPropagation();
        if (typeaheadRef.current.timer) clearTimeout(typeaheadRef.current.timer);
        typeaheadRef.current.buffer += key.toLowerCase();
        typeaheadRef.current.timer = setTimeout(() => {
          typeaheadRef.current.buffer = "";
        }, 500);
        const buffer = typeaheadRef.current.buffer;
        const start = (activeIndex + 1) % len;
        for (let i = 0; i < len; i++) {
          const idx = (start + i) % len;
          const label = (items[idx].textContent ?? "").toLowerCase();
          if (label.startsWith(buffer)) {
            setIndex(idx);
            break;
          }
        }
      }
    },
    [activeIndex, activate, close, setIndex]
  );

  const dropdownActive = active || visibleItems.some((d) => matches(pathname, d.href));

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        ref={triggerRef}
        role="tab"
        aria-current={dropdownActive ? "page" : undefined}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls="admin-dropdown-menu"
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        }}
        className={`${TAB_BASE} pr-1 ${
          dropdownActive ? ACTIVE_CLASSES : INACTIVE_CLASSES
        }`}
      >
        {item.icon && <span aria-hidden="true">{item.icon}</span>}
        <span className="min-w-0 overflow-hidden whitespace-nowrap text-ellipsis block">{item.label}</span>
        <ChevronDown className="w-3 h-3 shrink-0" />
      </button>
      {isOpen && (
        <div
          id="admin-dropdown-menu"
          role="menu"
          aria-label="Admin menu"
          className="absolute left-0 mt-1 w-48 bg-[var(--dropdown-bg)] border border-white/10 rounded-md shadow-xl p-1 z-20"
          onMouseDown={(e) => e.stopPropagation()}
          onKeyDown={onMenuKeyDown}
        >
          {visibleItems.map((d, i) => (
            <button
              key={i}
              role="menuitem"
              type="button"
              tabIndex={-1}
              data-href={d.href}
              onClick={(e) => {
                e.stopPropagation();
                activate(d.href);
              }}
              className="flex items-center gap-2 px-3 py-2 text-sm text-[#D6E0EE] hover:bg-white/10 hover:text-white block"
            >
              {d.icon && <span aria-hidden="true" className="w-4 h-4">{d.icon}</span>}
              {d.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Nav({ items, className = "" }: { items: NavItem[]; className?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const groups: NavItem[][] = [];
  let current: NavItem[] = [];
  items.forEach((item, i) => {
    if (i > 0 && item.group && items[i - 1].group !== item.group) {
      groups.push(current);
      current = [];
    }
    current.push(item);
  });
  if (current.length) groups.push(current);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = document.activeElement as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      const key = event.key;
      if (key >= "1" && key <= "9") {
        const index = parseInt(key, 10) - 1;
        const topLevel = items.filter((it) => !it.dropdown);
        if (topLevel[index]) {
          event.preventDefault();
          router.push(topLevel[index].href, { scroll: false });
          setIsDrawerOpen(false);
        }
      }
      if ((event.metaKey || event.ctrlKey) && key === "k") {
        event.preventDefault();
        const search = document.querySelector<HTMLInputElement>("input[type=search]");
        if (search) {
          search.focus();
          search.select();
        }
      }
      if (key === "Escape") {
        setIsDrawerOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [items, router]);

  return (
    <nav aria-label="Main" className={className}>
      <div className="hidden md:flex items-center gap-4 min-w-0">
        {groups.map((group, gi) => (
          <div key={gi} className="flex items-center gap-1 min-w-0">
            {group.map((item, ti) =>
              item.dropdown ? (
                <AdminDropdown key={ti} item={item} pathname={pathname} active={matches(pathname, item.href)} />
              ) : (
                <Tab key={ti} item={item} active={matches(pathname, item.href)} />
              )
            )}
          </div>
        ))}
      </div>

      <div className="md:hidden">
        <button
          onClick={() => setIsDrawerOpen(true)}
          className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-white/10 text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
          aria-label="Open navigation menu"
          aria-expanded={isDrawerOpen}
        >
          {isDrawerOpen ? <XIcon className="w-4 h-4" /> : <MenuIcon className="w-4 h-4" />}
        </button>
      </div>

      {isDrawerOpen && (
        <div className="fixed inset-0 z-50" onClick={() => setIsDrawerOpen(false)}>
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
          <div className="relative w-full max-w-xs bg-[#1E3A5F] shadow-xl border-r border-white/10 flex flex-col h-full" onClick={(e) => e.stopPropagation()}>
            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
              <h3 className="text-sm font-semibold text-white">Navigation</h3>
              <button
                onClick={() => setIsDrawerOpen(false)}
                className="flex items-center gap-1 px-2 py-1.5 text-sm text-[#D6E0EE] hover:bg-white/10 rounded-md hover:text-white"
              >
                <XIcon className="w-3 h-3 shrink-0" />
                <span className="sr-only">Close menu</span>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {groups.map((group, gi) => (
                <div key={gi} className="space-y-1">
                  {group.map((item, ti) =>
                    item.dropdown ? (
                      <div key={ti}>
                        <button
                          role="tab"
                          aria-haspopup="menu"
                          aria-expanded={false}
                          className="flex w-full items-center gap-2 px-3 py-2 text-sm text-[#D6E0EE] hover:bg-white/10 hover:text-white rounded-md"
                        >
                          {item.icon && <span aria-hidden="true">{item.icon}</span>}
                          {item.label}
                          <ChevronDown className="w-3 h-3 shrink-0 ml-auto" />
                        </button>
                        <div className="ml-3 space-y-0.5 border-l border-white/10 pl-3 py-1">
                          {(item.dropdown ?? []).map((d, di) => (
                          <Link
                            key={di}
                            href={d.href}
                            scroll={false}
                            onClick={() => setIsDrawerOpen(false)}
                            className="flex items-center gap-2 px-3 py-1.5 text-xs text-[#D6E0EE] hover:bg-white/10 hover:text-white rounded-md block"
                          >
                              {d.icon && <span aria-hidden="true" className="w-3 h-3 shrink-0">{d.icon}</span>}
                              {d.label}
                            </Link>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <Link
                        key={ti}
                        href={item.href}
                        scroll={false}
                        onClick={() => setIsDrawerOpen(false)}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-sm transition-colors rounded-md ${
                          matches(pathname, item.href)
                            ? "bg-[var(--page-bg)] text-[#14284B] font-bold"
                            : "text-[#D6E0EE] hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        {item.icon && <span aria-hidden="true">{item.icon}</span>}
                        {item.label}
                      </Link>
                    )
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}
