"use client";

import { useState } from "react";
import { UserPlus, Pencil, Trash2, Power, RotateCcw } from "lucide-react";
import { ActionForm } from "../ActionForm";
import { SearchForm } from "../SearchForm";
import { ScrollArea } from "../ScrollArea";
import { SortableTable } from "../SortableTable";
import { ActionModal, ActionIconButton, IconButton } from "@/components/ui";
import { createFaculty, deleteFaculty, toggleFaculty, updateFacultyName } from "./actions";

export type FacultyData = {
  id: number;
  fullName: string;
  active: boolean;
  department: { code: string; name: string } | null;
  _count: {
    slots: number;
    customSelections: number;
    sheetCustomFaculty: number;
  };
};

export function FacultyManager({
  faculty,
  canManage,
  fq,
  duplicates,
  hiddenParams,
}: {
  faculty: FacultyData[];
  canManage: boolean;
  fq: string;
  duplicates: { key: string; fullName: string; ids: number[] }[];
  hiddenParams: { cq?: string; rq?: string; tab?: string };
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [renaming, setRenaming] = useState<{ id: number; fullName: string } | null>(null);

  return (
    <section className="card min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">CET Faculty ({faculty.length})</h2>
          <p className="text-xs text-muted">
            All registered faculty belong to the College of Engineering and Technology (CET).
            Teaching minor or cross-cutting subjects does not alter department assignment.
          </p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="btn btn-primary whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4 shrink-0" />
            <span>Add faculty</span>
          </button>
        ) : null}
      </div>

      {duplicates.length > 0 ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <p className="font-semibold">
            {duplicates.length} possible duplicate roster name
            {duplicates.length === 1 ? "" : "s"} detected.
          </p>
          <ul className="mt-1 list-disc pl-4">
            {duplicates.slice(0, 10).map((d) => (
              <li key={d.key}>
                {d.fullName} — {d.ids.length} rows (IDs {d.ids.join(", ")})
              </li>
            ))}
          </ul>
          {duplicates.length > 10 ? (
            <p className="mt-1">…and {duplicates.length - 10} more.</p>
          ) : null}
        </div>
      ) : null}

      <SearchForm
        action="/master"
        name="fq"
        defaultValue={fq}
        placeholder="Search faculty name..."
        hidden={hiddenParams}
        scroll={false}
      />

      <ScrollArea className="rounded-lg border border-line" label="Faculty list">
        <SortableTable className="data-table min-w-[20rem]" label="Faculty">
          <caption className="visually-hidden">Faculty</caption>
          <thead>
            <tr>
              <th scope="col">
                <button type="button">Name</button>
              </th>
              <th scope="col">
                <button type="button">Department</button>
              </th>
              <th scope="col">
                <button type="button">Status</button>
              </th>
              {canManage ? (
                <th scope="col" className="text-right" aria-label="Actions">
                  Actions
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {faculty.map((f) => {
              const refCount =
                f._count.slots + f._count.customSelections + f._count.sheetCustomFaculty;
              const deleteConfirm =
                refCount > 0
                  ? `${f.fullName} is referenced by schedule or attendance history. They will be deactivated (not deleted) so all historical records are preserved. Continue?`
                  : `Delete ${f.fullName}? They have no schedule or attendance records. This cannot be undone.`;

              return (
                <tr key={f.id} className={f.active ? "" : "text-muted"}>
                  <td className="font-medium">{f.fullName}</td>
                  <td className="whitespace-nowrap text-xs font-semibold text-navy">
                    {f.department?.code ?? "Unassigned"}
                  </td>
                  <td>
                    {f.active ? (
                      <span className="badge badge-success">Active</span>
                    ) : (
                      <span className="badge badge-neutral">Inactive</span>
                    )}
                  </td>
                  {canManage ? (
                    <td className="whitespace-nowrap text-right align-middle">
                      <div className="flex items-center justify-end gap-1">
                        <ActionIconButton
                          action={toggleFaculty}
                          icon={f.active ? Power : RotateCcw}
                          label={f.active ? "Deactivate" : "Activate"}
                          tooltip={
                            f.active
                              ? `Deactivate ${f.fullName}`
                              : `Reactivate ${f.fullName}`
                          }
                          fields={{ id: f.id }}
                          variant="ghost"
                          confirm={
                            f.active
                              ? `Deactivate ${f.fullName}? They stay in the roster and all history is preserved.`
                              : `Reactivate ${f.fullName}?`
                          }
                          confirmTitle={f.active ? `Deactivate ${f.fullName}` : `Reactivate ${f.fullName}`}
                          pendingLabel={f.active ? "Deactivating…" : "Activating…"}
                        />
                        <IconButton
                          icon={Pencil}
                          label={`Rename ${f.fullName}`}
                          tooltip="Rename faculty"
                          variant="ghost"
                          onClick={() => setRenaming({ id: f.id, fullName: f.fullName })}
                        />
                        <ActionIconButton
                          action={deleteFaculty}
                          icon={Trash2}
                          label={`Delete ${f.fullName}`}
                          tooltip={`Delete ${f.fullName}`}
                          variant="danger"
                          fields={{ id: f.id }}
                          confirm={deleteConfirm}
                          confirmTitle={`Delete ${f.fullName}`}
                          pendingLabel="Deleting…"
                        />
                      </div>
                    </td>
                  ) : null}
                </tr>
              );
            })}
            {faculty.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 4 : 3} className="text-center text-muted py-6">
                  {fq ? "No faculty match your search." : "No faculty yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </SortableTable>
      </ScrollArea>

      {/* Add Faculty Modal */}
      <ActionModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add CET Faculty"
        description="New faculty members are automatically registered under the College of Engineering and Technology."
      >
        <ActionForm
          action={async (formData) => {
            const res = await createFaculty(formData);
            if (res.ok) setAddOpen(false);
            return res;
          }}
          submitLabel="Add faculty"
          pendingLabel="Adding faculty…"
          resetOnSuccess
        >
          <div className="space-y-3">
            <div>
              <label className="label req" htmlFor="faculty-fullname">
                Full name (Surname, Given Middle)
              </label>
              <input
                id="faculty-fullname"
                name="fullName"
                className="input"
                placeholder="Dela Cruz, Juan P."
                required
                autoFocus
              />
              <p className="hint">
                Format: Lastname, Firstname Middlename (e.g. Santos, Maria L.)
              </p>
            </div>
          </div>
        </ActionForm>
      </ActionModal>

      {/* Rename Faculty Modal */}
      <ActionModal
        open={renaming !== null}
        onClose={() => setRenaming(null)}
        title="Rename Faculty Member"
        description="Updates the faculty member's display name across schedules and attendance history."
      >
        {renaming ? (
          <ActionForm
            action={async (formData) => {
              const res = await updateFacultyName(formData);
              if (res.ok) setRenaming(null);
              return res;
            }}
            submitLabel="Save changes"
            pendingLabel="Saving changes…"
          >
            <input type="hidden" name="id" value={renaming.id} />
            <div className="space-y-3">
              <div>
                <label className="label req" htmlFor="rename-faculty-name">
                  Full name
                </label>
                <input
                  id="rename-faculty-name"
                  name="fullName"
                  defaultValue={renaming.fullName}
                  className="input"
                  required
                  autoFocus
                />
              </div>
            </div>
          </ActionForm>
        ) : null}
      </ActionModal>
    </section>
  );
}
