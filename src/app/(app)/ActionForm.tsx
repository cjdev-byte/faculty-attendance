"use client";

import { useActionState, useRef, type ReactNode } from "react";
import Form from "next/form";
import { useConfirm } from "./confirm";
import { actionFeedbackClass, actionFeedbackRole } from "./action-feedback";
import type { ActionResult } from "@/app/(app)/master/actions";

type Action = (formData: FormData) => Promise<ActionResult>;

export function ActionForm({
  action,
  children,
  submitLabel = "Save",
  pendingLabel = "Saving…",
  className = "",
  resetOnSuccess = false,
}: {
  action: Action;
  children: ReactNode;
  submitLabel?: string;
  pendingLabel?: string;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const runAction = async (_prev: ActionResult | null, formData: FormData) =>
    await action(formData);
  const [state, formAction, pending] = useActionState(runAction, null);
  // Remount only the fields after a successful reset so the fields clear while
  // the single inline live region below keeps the success message visible.
  const fieldsKey = resetOnSuccess && state?.ok ? state.message : "initial";

  return (
    <Form action={formAction} className={className}>
      <div key={fieldsKey}>{children}</div>
      {state ? (
        <p role={actionFeedbackRole(state)} className={"mt-2 " + actionFeedbackClass(state)}>
          {state.message}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary mt-2" disabled={pending} aria-busy={pending}>
        {pending ? <progress className="loading-spinner" aria-hidden /> : null}
        <span>{pending ? pendingLabel : submitLabel}</span>
      </button>
    </Form>
  );
}

export function ActionButton({
  action,
  label,
  fields,
  variant = "default",
  confirm,
  title,
  pendingLabel = "Working…",
}: {
  action: Action;
  label: string;
  fields: Record<string, string | number>;
  variant?: "default" | "danger";
  confirm?: string;
  title?: string;
  pendingLabel?: string;
}) {
  const runAction = async (_prev: ActionResult | null, formData: FormData) =>
    await action(formData);
  const [state, formAction, pending] = useActionState(runAction, null);
  const { confirm: askConfirm, dialog } = useConfirm();
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <>
      {dialog}
      <Form ref={formRef} action={formAction} className="inline">
        {Object.entries(fields).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <button
          type="submit"
          disabled={pending}
          title={title}
          aria-busy={pending}
          onClick={async (e) => {
            if (!confirm) return;
            e.preventDefault();
            const ok = await askConfirm({
              title: label,
              message: confirm,
              tone: variant === "danger" ? "danger" : "primary",
              confirmLabel: label,
            });
            if (ok) formRef.current?.requestSubmit();
          }}
          className={"btn btn-sm " + (variant === "danger" ? "btn-danger" : "")}
        >
          {pending ? <progress className="loading-spinner" aria-hidden /> : null}
          <span>{pending ? pendingLabel : label}</span>
        </button>
        {state ? (
          <span role={actionFeedbackRole(state)} className={"ml-2 " + actionFeedbackClass(state)}>
            {state.message}
          </span>
        ) : null}
      </Form>
    </>
  );
}
