"use client";

import { useState } from "react";
import { FolderPlus, Trash2 } from "lucide-react";
import { UNASSIGNED_COLLEGE_VALUE } from "@/lib/college-catalog";
import { ActionForm } from "../ActionForm";
import { SearchForm } from "../SearchForm";
import { ScrollArea } from "../ScrollArea";
import { SortableTable } from "../SortableTable";
import { ActionModal, ActionIconButton } from "@/components/ui";
import { createCourse, deleteCourse } from "./actions";

export type CourseData = {
  id: number;
  code: string;
  name: string | null;
  college: { code: string; name: string } | null;
};

type CollegeOption = { id: number; code: string; name: string };

export function ProgramsManager({
  courses,
  colleges,
  canManage,
  cq,
  hiddenParams,
}: {
  courses: CourseData[];
  colleges: CollegeOption[];
  canManage: boolean;
  cq: string;
  hiddenParams: { fq?: string; rq?: string; tab?: string };
}) {
  const [addOpen, setAddOpen] = useState(false);
  const defaultCollege = colleges[0]?.id ?? UNASSIGNED_COLLEGE_VALUE;

  return (
    <section className="card min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">Programs ({courses.length})</h2>
          <p className="text-xs text-muted">Academic programs and their assigned college.</p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="btn btn-primary whitespace-nowrap"
          >
            <FolderPlus className="h-4 w-4 shrink-0" />
            <span>Add program</span>
          </button>
        ) : null}
      </div>

      <SearchForm
        action="/master"
        name="cq"
        defaultValue={cq}
        placeholder="Search program code or name..."
        hidden={hiddenParams}
        scroll={false}
      />

      <ScrollArea className="rounded-lg border border-line" label="Programs list">
        <SortableTable className="data-table min-w-[34rem]" label="Programs">
          <caption className="visually-hidden">Programs</caption>
          <thead>
            <tr>
              <th scope="col">
                <button type="button">Code</button>
              </th>
              <th scope="col">
                <button type="button">Name</button>
              </th>
              <th scope="col">
                <button type="button">College</button>
              </th>
              {canManage ? (
                <th scope="col" className="text-right" aria-label="Actions">
                  Actions
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {courses.map((c) => (
              <tr key={c.id}>
                <td className="font-semibold text-navy">{c.code}</td>
                <td>{c.name || <span className="text-muted italic">—</span>}</td>
                <td className="whitespace-nowrap text-xs font-medium text-navy">
                  {c.college ? `${c.college.code} — ${c.college.name}` : "Unassigned"}
                </td>
                {canManage ? (
                  <td className="whitespace-nowrap text-right align-middle">
                    <div className="flex items-center justify-end gap-1">
                      <ActionIconButton
                        action={deleteCourse}
                        icon={Trash2}
                        label={`Delete program ${c.code}`}
                        tooltip={`Delete program ${c.code}`}
                        variant="danger"
                        fields={{ id: c.id }}
                        confirm={`Delete program ${c.code}? This cannot be undone.`}
                        confirmTitle={`Delete program ${c.code}`}
                        pendingLabel="Deleting…"
                      />
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
            {courses.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 4 : 3} className="text-center text-muted py-6">
                  {cq ? "No programs match your search." : "No programs yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </SortableTable>
      </ScrollArea>

      {/* Add Program Modal */}
      <ActionModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add program"
        description="Register an academic degree or specialization program and its college."
      >
        <ActionForm
          action={async (formData) => {
            const res = await createCourse(formData);
            if (res.ok) setAddOpen(false);
            return res;
          }}
          submitLabel="Add program"
          pendingLabel="Adding program…"
          resetOnSuccess
        >
          <div className="space-y-3">
            <div>
              <label className="label req" htmlFor="program-code">
                Program code
              </label>
              <input
                id="program-code"
                name="code"
                className="input"
                placeholder="e.g. BSIT, BSCS, BSCpE"
                required
                autoFocus
              />
            </div>
            <div>
              <label className="label" htmlFor="program-name">
                Full title (optional)
              </label>
              <input
                id="program-name"
                name="name"
                className="input"
                placeholder="e.g. Bachelor of Science in Information Technology"
              />
            </div>
            <div>
              <label className="label" htmlFor="program-college">
                College
              </label>
              <select
                id="program-college"
                name="collegeId"
                className="input"
                defaultValue={String(defaultCollege)}
              >
                <option value={UNASSIGNED_COLLEGE_VALUE}>Unassigned</option>
                {colleges.map((college) => (
                  <option key={college.id} value={college.id}>
                    {college.code} — {college.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </ActionForm>
      </ActionModal>
    </section>
  );
}
