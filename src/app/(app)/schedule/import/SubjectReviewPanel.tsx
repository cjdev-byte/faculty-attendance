"use client";

import { useState, useEffect, useRef, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import { displayProgramCode } from "@/lib/college-catalog";

type PendingShared = {
  subject: string;
  subjectName?: string | null;
  nonCetCourses: number;
  cetPrograms: string[];
};

type UnconfirmedMajor = {
  subject: string;
  subjectName?: string | null;
  cetPrograms: string[];
  soleDependencyInstructors: { instructor: string; nameKey: string; program: string }[];
};

type OverrideRow = {
  subject: string;
  subjectName?: string | null;
  class: "MAJOR" | "SHARED";
  note: string | null;
  updatedByName: string | null;
  updatedAt: string;
};

type Tab = "unconfirmed" | "shared" | "overrides";

function decisionLabel(cls: "MAJOR" | "SHARED") {
  return cls === "MAJOR" ? "Confirm MAJOR" : "Set SHARED";
}

const DECISION_TIMEOUT_MS = 10000;

function subjectLabel(subject: string, subjectName?: string | null) {
  if (subjectName) return `${subject} — ${subjectName}`;
  return subject;
}

function SubjectCard({
  subject,
  subjectName,
  context,
  existingClass,
  onSaved,
}: {
  subject: string;
  subjectName?: string | null;
  context: ReactNode;
  existingClass: "MAJOR" | "SHARED" | null;
  onSaved: (cls: "MAJOR" | "SHARED") => void;
}) {
  const [busy, setBusy] = useState<"MAJOR" | "SHARED" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirmed = existingClass != null;
  const abortRef = useRef<AbortController | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  async function decide(cls: "MAJOR" | "SHARED") {
    if (submittingRef.current) return;
    setError(null);
    setBusy(cls);

    // Cancel any in-flight request for this card before starting a new one.
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeoutId = setTimeout(
        () => reject(new Error("timeout")),
        DECISION_TIMEOUT_MS,
      );
    });

    submittingRef.current = true;
    try {
      const response = await Promise.race([
        fetch("/api/subjects/override", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subject, class: cls, note: "" }),
          signal: controller.signal,
        }),
        timeoutPromise,
      ]);
      clearTimeout(timeoutId);

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        const message =
          response.status === 401
            ? "Session expired. Please sign in again."
            : response.status === 403
              ? "You do not have permission to change this subject."
              : response.status === 429
                ? "Too many requests. Wait a moment and try again."
                : data.error ?? "The override was not saved.";
        setError(message);
        return;
      }

      onSaved(cls);
      const opposite = cls === "MAJOR" ? "SHARED" : "MAJOR";
      toast.success(`${subject} saved as ${cls}.`, {
        action: {
          label: `Set ${opposite}`,
          onClick: () => decide(opposite),
        },
        duration: 5000,
      });
      return;
    } catch (err) {
      if ((err as Error).message === "timeout") {
        setError("The request timed out. Check your connection and try again.");
      } else if ((err as Error).name === "AbortError") {
        return; // Superseded by a newer request.
      } else {
        setError("Could not reach the server. Check your connection and try again.");
      }
    } finally {
      submittingRef.current = false;
      setBusy(null);
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  return (
    <li className="rounded-md border border-line bg-white p-3 min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <strong className="text-sm truncate min-w-0 block">{subjectLabel(subject, subjectName)}</strong>
          <p className="text-xs text-muted truncate min-w-0 block">{context}</p>
        </div>
        <div className="flex items-end gap-2">
          {confirmed ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">
              Confirmed {existingClass}
            </span>
          ) : (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="btn btn-primary shrink-0"
                    disabled={busy != null}
                    onClick={() => decide("MAJOR")}
                  >
                    <span>{busy === "MAJOR" ? "Saving…" : decisionLabel("MAJOR")}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>Treat this subject as a major (program-specific) course for every CET program it appears in.</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="btn shrink-0"
                    disabled={busy != null}
                    onClick={() => decide("SHARED")}
                  >
                    <span>{busy === "SHARED" ? "Saving…" : decisionLabel("SHARED")}</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent>Treat this subject as shared/general education — it stays out of SOLID major rosters until a stored decision exists.</TooltipContent>
              </Tooltip>
            </>
          )}
        </div>
      </div>
      {error ? <p className="mt-2 text-xs text-red-700">{error}</p> : null}
    </li>
  );
}

export function SubjectReviewPanel({
  pendingShared,
  unconfirmedMajor,
  overrides,
}: {
  pendingShared: PendingShared[];
  unconfirmedMajor: UnconfirmedMajor[];
  overrides: OverrideRow[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(unconfirmedMajor.length > 0 ? "unconfirmed" : "shared");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = document.activeElement as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      const key = event.key;
      if (key === "1") setTab("unconfirmed");
      else if (key === "2") setTab("shared");
      else if (key === "3") setTab("overrides");
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  function saved(subject: string, cls: "MAJOR" | "SHARED") {
    setMessage(`${subject} saved as ${cls}.`);
    router.refresh();
  }

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "unconfirmed", label: "Unconfirmed MAJOR", count: unconfirmedMajor.length },
    { id: "shared", label: "Shared subject review", count: pendingShared.length },
    { id: "overrides", label: "Recorded overrides", count: overrides.length },
  ];

  return (
    <section className="card space-y-3" aria-labelledby="subject-review-title">
      <div>
        <h2 id="subject-review-title" className="text-sm font-semibold text-navy">
          Subject classification decisions
        </h2>
        <p className="text-xs text-muted">
          Derived classes are a starting point. Confirm or override each subject below. Decisions
          apply to every program view and the Excel export.
        </p>
      </div>

      {message ? (
        <div className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800" role="status">
          {message}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-1 border-b border-line pb-2" role="tablist">
        {tabs.map((item) => {
          const active = tab === item.id;
          const tabHelp: Record<string, string> = {
            unconfirmed: "Subjects offered to exactly one CET program — confirm whether each is MAJOR or SHARED.",
            shared: "Subjects taught in both CET and non-CET courses — review whether they are major or general education.",
            overrides: "All stored subject classification decisions. Click a subject to change its class.",
          };
          return (
            <Tooltip key={`tip-${item.id}`}>
              <TooltipTrigger asChild>
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={
                    "shrink-0 px-3 py-1.5 text-xs font-medium transition-colors relative z-10 whitespace-nowrap " +
                    (active
                      ? "bg-white text-navy border border-line border-t border-l border-r border-b-0 -mb-px rounded-t-lg " +
                        "before:content-[''] before:absolute before:bottom-[-16px] before:left-[-1px] before:w-[16px] before:h-[16px] before:bg-white before:border-b-0 before:border-t-0 before:border-r-0 before:border-l-[1px] before:border-line before:rounded-bl-[16px] " +
                        "after:content-[''] after:absolute after:bottom-[-16px] after:right-[-1px] after:w-[16px] after:h-[16px] after:bg-white after:border-b-0 after:border-t-0 after:border-l-0 after:border-r-[1px] after:border-line after:rounded-br-[16px]"
                      : "text-muted border-b border-transparent hover:text-ink")
                  }
                  onClick={() => setTab(item.id)}
                >
                  {item.label} ({item.count})
                </button>
              </TooltipTrigger>
              <TooltipContent>{tabHelp[item.id]}</TooltipContent>
            </Tooltip>
          );
        })}
      </div>

      {tab === "unconfirmed" ? (
        <div className="space-y-2">
          <p className="text-xs text-muted">
            Offered to exactly one CET program and no non-CET course, so the workbook cannot show
            whether it is a major or general-education subject.
          </p>
          {unconfirmedMajor.length === 0 ? (
            <p className="text-xs text-muted">No unconfirmed MAJOR subjects in the current snapshot.</p>
          ) : (
            <ul className="space-y-2">
              {unconfirmedMajor.map((item) => (
                <SubjectCard
                  key={item.subject}
                  subject={item.subject}
                  subjectName={item.subjectName}
                  existingClass={null}
                  context={
                    <>
                      CET program: {item.cetPrograms.map(displayProgramCode).join(", ")}
                      {item.soleDependencyInstructors.length > 0 ? (
                        <>
                          ·{" "}
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="underline underline-offset-4 hover:text-navy-2 cursor-pointer">
                                SOLID
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>
                              SOLID means this faculty member is the only instructor available for
                              this subject — if they leave, no one can teach it.
                            </TooltipContent>
                          </Tooltip>{" "}
                          only because of this subject:{item.soleDependencyInstructors
                            .map((person) => person.instructor)
                            .join(", ")}
                        </>
                      ) : null}
                    </>
                  }
                  onSaved={(cls) => saved(item.subject, cls)}
                />
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {tab === "shared" ? (
        <div className="space-y-2">
          <p className="text-xs text-muted">
            Weakly shared subjects stay out of SOLID rosters until a stored decision exists.
          </p>
          {pendingShared.length === 0 ? (
            <p className="text-xs text-muted">No shared subjects are awaiting review.</p>
          ) : (
            <ul className="space-y-2">
              {pendingShared.map((item) => (
                <SubjectCard
                  key={item.subject}
                  subject={item.subject}
                  subjectName={item.subjectName}
                  existingClass={null}
                  context={`${item.nonCetCourses} non-CET course${
                    item.nonCetCourses === 1 ? "" : "s"
                  }; CET programs: ${item.cetPrograms.map(displayProgramCode).join(", ")}`}
                  onSaved={(cls) => saved(item.subject, cls)}
                />
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {tab === "overrides" ? (
        <div className="space-y-2">
          {overrides.length === 0 ? (
            <p className="text-xs text-muted">No subject overrides recorded yet.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-line">
                  <th className="py-1 pr-2">Subject</th>
                  <th className="py-1 pr-2">Class</th>
                  <th className="py-1 pr-2">Updated</th>
                </tr>
              </thead>
              <tbody>
                {overrides.map((row) => (
                  <tr key={row.subject} className="border-b border-line/60">
                    <td className="py-1 pr-2 font-medium">
                      {subjectLabel(row.subject, row.subjectName)}
                    </td>
                    <td className="py-1 pr-2">{row.class}</td>
                    <td className="py-1 text-muted">
                      {row.updatedAt.slice(0, 10)}
                      {row.updatedByName ? ` · ${row.updatedByName}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : null}
    </section>
  );
}
