"use client";

import { useState } from "react";
import { DoorOpen, Trash2 } from "lucide-react";
import { ActionForm } from "../ActionForm";
import { SearchForm } from "../SearchForm";
import { ScrollArea } from "../ScrollArea";
import { SortableTable } from "../SortableTable";
import { ActionModal, ActionIconButton } from "@/components/ui";
import { createRoom, deleteRoom } from "./actions";

export type RoomData = {
  id: number;
  code: string;
  type: string;
};

export function RoomsManager({
  rooms,
  canManage,
  rq,
  hiddenParams,
}: {
  rooms: RoomData[];
  canManage: boolean;
  rq: string;
  hiddenParams: { fq?: string; cq?: string; tab?: string };
}) {
  const [addOpen, setAddOpen] = useState(false);

  return (
    <section className="card min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="section-title">Rooms ({rooms.length})</h2>
          <p className="text-xs text-muted">
            Classrooms, laboratories, and instruction spaces assigned to schedules.
          </p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="btn btn-primary whitespace-nowrap"
          >
            <DoorOpen className="h-4 w-4 shrink-0" />
            <span>Add room</span>
          </button>
        ) : null}
      </div>

      <SearchForm
        action="/master"
        name="rq"
        defaultValue={rq}
        placeholder="Search room code..."
        hidden={hiddenParams}
        scroll={false}
      />

      <ScrollArea className="rounded-lg border border-line" label="Rooms list">
        <SortableTable className="data-table min-w-[20rem]" label="Rooms">
          <caption className="visually-hidden">Rooms</caption>
          <thead>
            <tr>
              <th scope="col">
                <button type="button">Code</button>
              </th>
              <th scope="col">
                <button type="button">Type</button>
              </th>
              {canManage ? (
                <th scope="col" className="text-right" aria-label="Actions">
                  Actions
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (
              <tr key={r.id}>
                <td className="font-semibold text-navy">{r.code}</td>
                <td>
                  <span
                    className={
                      "badge " +
                      (r.type === "ONLINE"
                        ? "badge-info"
                        : r.type === "TBA"
                          ? "badge-warn"
                          : "badge-neutral")
                    }
                  >
                    {r.type}
                  </span>
                </td>
                {canManage ? (
                  <td className="whitespace-nowrap text-right align-middle">
                    <div className="flex items-center justify-end gap-1">
                      <ActionIconButton
                        action={deleteRoom}
                        icon={Trash2}
                        label={`Delete room ${r.code}`}
                        tooltip={`Delete room ${r.code}`}
                        variant="danger"
                        fields={{ id: r.id }}
                        confirm={`Delete room ${r.code}? This cannot be undone.`}
                        confirmTitle={`Delete room ${r.code}`}
                        pendingLabel="Deleting…"
                      />
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
            {rooms.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 3 : 2} className="text-center text-muted py-6">
                  {rq ? "No rooms match your search." : "No rooms yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </SortableTable>
      </ScrollArea>

      {/* Add Room Modal */}
      <ActionModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Room"
        description="Register a physical room, laboratory, or instruction space."
      >
        <ActionForm
          action={async (formData) => {
            const res = await createRoom(formData);
            if (res.ok) setAddOpen(false);
            return res;
          }}
          submitLabel="Add room"
          pendingLabel="Adding room…"
          resetOnSuccess
        >
          <div className="space-y-3">
            <div>
              <label className="label req" htmlFor="room-code">
                Room code
              </label>
              <input
                id="room-code"
                name="code"
                className="input"
                placeholder="e.g. EMM302, LAB1, TBA"
                required
                autoFocus
              />
            </div>
            <div>
              <label className="label" htmlFor="room-type">
                Type
              </label>
              <select id="room-type" name="type" className="select" defaultValue="PHYSICAL">
                <option value="PHYSICAL">Physical Classroom / Laboratory</option>
                <option value="ONLINE">Online Instruction</option>
                <option value="TBA">TBA (To Be Announced)</option>
              </select>
            </div>
          </div>
        </ActionForm>
      </ActionModal>
    </section>
  );
}
