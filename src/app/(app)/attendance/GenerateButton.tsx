"use client";

import { useFormStatus } from "react-dom";

/**
 * Submit control for the attendance generation form. The route's loading.tsx
 * supplies the full-page fallback; this gives immediate button-level feedback.
 */
export function GenerateButton() {
  const { pending } = useFormStatus();

  return (
    <button type="submit" className="btn btn-primary" disabled={pending} aria-busy={pending}>
      {pending ? <progress className="loading-spinner" aria-hidden /> : null}
      <span>{pending ? "Generating sheets…" : "Generate"}</span>
    </button>
  );
}
