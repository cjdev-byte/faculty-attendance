"use client";

import * as React from "react";
import { Tooltip, TooltipTrigger, TooltipContent } from "./tooltip";

export type IconButtonVariant = "default" | "primary" | "danger" | "ghost" | "outline";
export type IconButtonSize = "xs" | "sm" | "md" | "lg";

export interface IconButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** The Lucide or vector icon component to render */
  icon: React.ComponentType<{ className?: string }>;
  /** Descriptive accessible label for screen readers and mobile touch devices (required) */
  label: string;
  /** Text in the floating tooltip (defaults to label) */
  tooltip?: string;
  /** Tooltip placement */
  tooltipSide?: "top" | "bottom" | "left" | "right";
  /** Button visual style */
  variant?: IconButtonVariant;
  /** Button sizing tier */
  size?: IconButtonSize;
}

/**
 * Accessible Icon-Only Button with an automatic floating tooltip.
 * - Displays floating tooltip on mouse hover (after 150ms delay) and on keyboard focus.
 * - Automatically dismisses on leave, blur, or Escape.
 * - Guarantees an accessible aria-label so it works without hover on touch devices.
 * - Pointer-events on the tooltip are transparent so clicks are never blocked.
 */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      icon: Icon,
      label,
      tooltip,
      tooltipSide = "top",
      variant = "default",
      size = "sm",
      className = "",
      disabled = false,
      type = "button",
      onClick,
      ...props
    },
    ref,
  ) => {
    const tooltipText = tooltip ?? label;

    const sizeClasses: Record<IconButtonSize, string> = {
      xs: "h-7 w-7 min-h-[1.75rem] min-w-[1.75rem] p-1 text-xs",
      sm: "h-8 w-8 min-h-[2rem] min-w-[2rem] p-1.5 text-xs",
      md: "h-9 w-9 min-h-[2.25rem] min-w-[2.25rem] p-2 text-sm",
      lg: "h-10 w-10 min-h-[2.5rem] min-w-[2.5rem] p-2.5 text-base",
    };

    const variantClasses: Record<IconButtonVariant, string> = {
      default:
        "border border-line bg-white text-navy hover:bg-slate-50 hover:text-navy-deep focus-visible:border-navy-2",
      primary:
        "border border-navy bg-navy text-white hover:bg-navy-deep focus-visible:ring-2 focus-visible:ring-white",
      danger:
        "border border-red-200 bg-white text-red-700 hover:bg-red-50 hover:border-red-400 focus-visible:border-red-600",
      ghost:
        "border-transparent bg-transparent text-slate-600 hover:bg-slate-100 hover:text-navy",
      outline:
        "border border-line bg-transparent text-slate-700 hover:bg-slate-100 hover:text-navy",
    };

    const buttonElement = (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        aria-label={label}
        onClick={onClick}
        className={
          `inline-flex items-center justify-center rounded-md font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 select-none ${sizeClasses[size]} ${variantClasses[variant]} ` +
          className
        }
        {...props}
      >
        <Icon className="h-4 w-4 shrink-0" />
      </button>
    );

    if (!tooltipText) {
      return buttonElement;
    }

    return (
      <Tooltip>
        <TooltipTrigger asChild>{buttonElement}</TooltipTrigger>
        <TooltipContent side={tooltipSide}>{tooltipText}</TooltipContent>
      </Tooltip>
    );
  },
);

IconButton.displayName = "IconButton";
