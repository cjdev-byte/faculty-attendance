"use client";

import { useActionState, useRef } from "react";
import { useConfirm } from "@/app/(app)/confirm";
import type { ActionResult } from "@/app/(app)/master/actions";
import { IconButton, type IconButtonVariant, type IconButtonSize } from "./IconButton";

type Action = (formData: FormData) => Promise<ActionResult>;

/**
 * ActionIconButton
 * Connects a server action with an accessible IconButton, a floating tooltip,
 * and an optional confirmation dialog via useConfirm.
 */
export function ActionIconButton({
  action,
  icon: Icon,
  label,
  tooltip,
  tooltipSide = "top",
  fields,
  variant = "default",
  size = "sm",
  confirm,
  confirmTitle,
  className = "",
  disabled = false,
}: {
  action: Action;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  tooltip?: string;
  tooltipSide?: "top" | "bottom" | "left" | "right";
  fields: Record<string, string | number>;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  confirm?: string;
  confirmTitle?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    async (_prev: ActionResult | null, formData: FormData) => action(formData),
    null,
  );
  const { confirm: askConfirm, dialog } = useConfirm();
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <>
      {dialog}
      <form ref={formRef} action={formAction} className="inline-block">
        {Object.entries(fields).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <IconButton
          icon={Icon}
          type="submit"
          label={label}
          tooltip={pending ? "Saving…" : (tooltip ?? label)}
          tooltipSide={tooltipSide}
          variant={variant}
          size={size}
          disabled={disabled || pending}
          className={className}
          onClick={async (e) => {
            if (!confirm) return;
            e.preventDefault();
            const ok = await askConfirm({
              title: confirmTitle ?? label,
              message: confirm,
              tone: variant === "danger" ? "danger" : "primary",
              confirmLabel: label,
            });
            if (ok) formRef.current?.requestSubmit();
          }}
        />
        {state ? (
          <span
            role={state.ok ? "status" : "alert"}
            className={
              "ml-2 status-inline " +
              (state.ok ? "status-inline-success" : "status-inline-error")
            }
          >
            {state.message}
          </span>
        ) : null}
      </form>
    </>
  );
}
