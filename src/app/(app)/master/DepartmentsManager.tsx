"use client";

import { UserRoundMinus } from "lucide-react";
import { ActionForm } from "../ActionForm";
import { ActionIconButton } from "@/components/ui";
import { buildDepartmentDirectory } from "@/lib/department-directory";
import { removeFacultyDepartment, updateFacultyDepartment } from "./actions";

type DepartmentOption = { id: number; code: string; name: string };

type RosterFaculty = {
  id: number;
  fullName: string;
  departmentId: number | null;
  department: { code: string; name: string } | null;
};

export function DepartmentsManager({
  colleges,
  faculty,
  canManage,
}: {
  colleges: DepartmentOption[];
  faculty: RosterFaculty[];
  canManage: boolean;
}) {
  const { departments, unassigned } = buildDepartmentDirectory(colleges, faculty);
  const assignableFaculty = [...unassigned, ...faculty].filter(
    (person, index, all) => all.findIndex((other) => other.id === person.id) === index,
  );

  return (
    <div className="space-y-4">
      {canManage ? (
        <section className="card min-w-0 space-y-3">
          <div>
            <h2 className="section-title">Assign faculty department</h2>
            <p className="text-xs text-muted">
              Department membership is official attendance scope. Teaching a program does not
              change it.
            </p>
          </div>
          <ActionForm
            action={updateFacultyDepartment}
            submitLabel="Assign department"
            pendingLabel="Assigning…"
            resetOnSuccess
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label req" htmlFor="department-faculty">
                  Faculty member
                </label>
                <select id="department-faculty" name="id" className="input" required defaultValue="">
                  <option value="" disabled>
                    Choose faculty…
                  </option>
                  {assignableFaculty.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.fullName}
                      {person.department ? ` (${person.department.code})` : " (Unassigned)"}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label req" htmlFor="department-name">
                  Department
                </label>
                <select
                  id="department-name"
                  name="departmentId"
                  className="input"
                  required
                  defaultValue={colleges[0]?.id ?? ""}
                >
                  {colleges.map((college) => (
                    <option key={college.id} value={college.id}>
                      {college.code} — {college.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </ActionForm>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {departments.map((department) => (
          <section key={department.id} className="card min-w-0 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="section-title">{department.code}</h2>
                <p className="text-xs text-muted">{department.name}</p>
              </div>
              <span className="badge badge-neutral">{department.members.length} faculty</span>
            </div>
            <ul className="space-y-2">
              {department.members.map((member) => (
                <li
                  key={member.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2 text-sm"
                >
                  <span className="min-w-0 truncate">{member.fullName}</span>
                  {canManage ? (
                    <ActionIconButton
                      action={removeFacultyDepartment}
                      icon={UserRoundMinus}
                      label={`Remove ${member.fullName} from ${department.code}`}
                      tooltip="Remove from department"
                      variant="ghost"
                      fields={{ id: member.id }}
                      confirm={`Remove ${member.fullName} from ${department.code}?`}
                      confirmTitle="Remove from department"
                      pendingLabel="Removing…"
                    />
                  ) : null}
                </li>
              ))}
              {department.members.length === 0 ? (
                <li className="text-sm text-muted">No faculty assigned.</li>
              ) : null}
            </ul>
          </section>
        ))}
      </div>

      {unassigned.length > 0 ? (
        <section className="card min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="section-title">Unassigned faculty</h2>
              <p className="text-xs text-muted">
                These faculty members are outside official attendance scope until assigned.
              </p>
            </div>
            <span className="badge badge-warn">{unassigned.length}</span>
          </div>
          <ul className="flex flex-wrap gap-2">
            {unassigned.map((person) => (
              <li key={person.id} className="badge badge-neutral">
                {person.fullName}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
