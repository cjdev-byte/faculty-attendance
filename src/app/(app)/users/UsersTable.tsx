"use client";

import { useState } from "react";
import { Settings2, Power, RotateCcw, Shield, KeyRound } from "lucide-react";
import { ActionForm } from "../ActionForm";
import { ScrollArea } from "../ScrollArea";
import { ActionModal, ActionIconButton, IconButton } from "@/components/ui";
import { assignRoles, resetPassword, toggleUserActive } from "./actions";
import {
  nextUserTab,
  userPanelA11yProps,
  userTabA11yProps,
  userTabId,
  type UserTab,
} from "./user-tabs";

export type RoleOption = {
  id: number;
  name: string;
};

export type UserRowData = {
  id: number;
  name: string;
  username: string;
  active: boolean;
  mustChangePassword: boolean;
  userRoles: { role: RoleOption }[];
};

export function UsersTable({
  users,
  roles,
  canManageUsers,
}: {
  users: UserRowData[];
  roles: RoleOption[];
  canManageUsers: boolean;
}) {
  const [managingUser, setManagingUser] = useState<UserRowData | null>(null);
  const [activeTab, setActiveTab] = useState<UserTab>("roles");
  const [showResetPassword, setShowResetPassword] = useState(false);

  function openManage(user: UserRowData) {
    setManagingUser(user);
    setActiveTab("roles");
    setShowResetPassword(false);
  }

  function closeManage() {
    setManagingUser(null);
    setShowResetPassword(false);
  }

  return (
    <>
      <ScrollArea label="Users">
        <table className="data-table">
          <caption className="visually-hidden">Users</caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Username</th>
              <th scope="col">Roles</th>
              <th scope="col">Status</th>
              {canManageUsers ? (
                <th scope="col" className="text-right" aria-label="Actions">
                  Actions
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.active ? "" : "text-muted"}>
                <td className="font-medium text-navy">{u.name}</td>
                <td className="font-mono text-xs">@{u.username}</td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    {u.userRoles.map((ur) => (
                      <span key={ur.role.id} className="badge badge-neutral">
                        {ur.role.name}
                      </span>
                    ))}
                    {u.userRoles.length === 0 ? (
                      <span className="text-xs text-muted italic">No roles</span>
                    ) : null}
                  </div>
                </td>
                <td>
                  <div className="flex flex-wrap items-center gap-1">
                    {u.active ? (
                      <span className="badge badge-success">Active</span>
                    ) : (
                      <span className="badge badge-neutral">Inactive</span>
                    )}
                    {u.mustChangePassword ? (
                      <span className="badge badge-warn">Password change required</span>
                    ) : null}
                  </div>
                </td>
                {canManageUsers ? (
                  <td className="whitespace-nowrap text-right align-middle">
                    <div className="flex items-center justify-end gap-1">
                      <ActionIconButton
                        action={toggleUserActive}
                        icon={u.active ? Power : RotateCcw}
                        label={
                          u.active ? `Deactivate ${u.name}` : `Reactivate ${u.name}`
                        }
                        tooltip={
                          u.active
                            ? `Deactivate ${u.name}`
                            : `Reactivate ${u.name}`
                        }
                        fields={{ userId: u.id }}
                        variant="ghost"
                        confirm={
                          u.active
                            ? `Deactivate user ${u.name}? They will not be able to sign in.`
                            : `Reactivate user ${u.name}?`
                        }
                        confirmTitle={u.active ? `Deactivate ${u.name}` : `Reactivate ${u.name}`}
                        pendingLabel={u.active ? "Deactivating…" : "Reactivating…"}
                      />
                      <IconButton
                        icon={Settings2}
                        label={`Manage user ${u.name}`}
                        tooltip="Manage roles & password"
                        variant="ghost"
                        onClick={() => openManage(u)}
                      />
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
            {users.length === 0 ? (
              <tr>
                <td colSpan={canManageUsers ? 5 : 4} className="text-center text-muted py-6">
                  No users found.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </ScrollArea>

      {/* Manage User Modal */}
      {managingUser ? (
        <ActionModal
          open={true}
          onClose={closeManage}
          title={`Manage User: ${managingUser.name}`}
          description={`@${managingUser.username} · Configure security permissions and password.`}
          maxWidth="max-w-xl"
        >
          <div className="space-y-4">
            {/* Modal Tabs */}
            <div
              role="tablist"
              aria-label={`Settings for ${managingUser.name}`}
              className="flex border-b border-line gap-2"
            >
              <button
                {...userTabA11yProps("roles", activeTab)}
                onClick={() => setActiveTab("roles")}
                onKeyDown={(event) => {
                  const next = nextUserTab(activeTab, event.key);
                  if (!next) return;
                  event.preventDefault();
                  setActiveTab(next);
                  document.getElementById(userTabId(next))?.focus();
                }}
                className={
                  "inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors " +
                  (activeTab === "roles"
                    ? "border-navy text-navy"
                    : "border-transparent text-muted hover:text-ink")
                }
              >
                <Shield className="h-3.5 w-3.5" aria-hidden />
                <span>Role Assignment</span>
              </button>
              <button
                {...userTabA11yProps("password", activeTab)}
                onClick={() => setActiveTab("password")}
                onKeyDown={(event) => {
                  const next = nextUserTab(activeTab, event.key);
                  if (!next) return;
                  event.preventDefault();
                  setActiveTab(next);
                  document.getElementById(userTabId(next))?.focus();
                }}
                className={
                  "inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors " +
                  (activeTab === "password"
                    ? "border-navy text-navy"
                    : "border-transparent text-muted hover:text-ink")
                }
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden />
                <span>Reset Password</span>
              </button>
            </div>

            {/* Tab 1: Roles */}
            {activeTab === "roles" ? (
              <div {...userPanelA11yProps("roles")}>
                <ActionForm
                  action={async (formData) => {
                    const res = await assignRoles(formData);
                    if (res.ok) {
                      const selected = new Set(
                        formData.getAll("roleIds").map((value) => Number(value)),
                      );
                      setManagingUser((prev) =>
                        prev
                          ? {
                              ...prev,
                              userRoles: roles
                                .filter((role) => selected.has(role.id))
                                .map((role) => ({ role })),
                            }
                          : prev,
                      );
                    }
                    return res;
                  }}
                  submitLabel="Save roles"
                  pendingLabel="Saving roles…"
                >
                  <input type="hidden" name="userId" value={managingUser.id} />
                  <div className="space-y-3">
                    <p className="text-xs text-muted">
                      Select the roles assigned to this user. Each role grants specific operational
                      and administrative permissions.
                    </p>
                    <fieldset>
                      <legend className="visually-hidden">Roles for {managingUser.name}</legend>
                      <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-line bg-slate-50 p-3 sm:grid-cols-3">
                        {roles.map((role) => (
                          <label
                            key={role.id}
                            className="flex items-center gap-2 text-xs font-medium cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              name="roleIds"
                              value={role.id}
                              defaultChecked={managingUser.userRoles.some(
                                (ur) => ur.role.id === role.id,
                              )}
                              className="rounded border-line text-navy focus:ring-navy h-4 w-4"
                            />
                            <span>{role.name}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                </ActionForm>
              </div>
            ) : null}

            {/* Tab 2: Password */}
            {activeTab === "password" ? (
              <div {...userPanelA11yProps("password")}>
                <ActionForm
                  action={async (formData) => {
                    const res = await resetPassword(formData);
                    if (res.ok) {
                      setShowResetPassword(false);
                      setManagingUser((prev) =>
                        prev ? { ...prev, mustChangePassword: true } : prev,
                      );
                    }
                    return res;
                  }}
                  submitLabel="Reset password"
                  pendingLabel="Resetting password…"
                >
                  <input type="hidden" name="userId" value={managingUser.id} />
                  <div className="space-y-3">
                    <p className="text-xs text-muted">
                      Set a new temporary password (at least 8 characters). The user will be required
                      to change it upon their next login.
                    </p>
                    <p className="text-xs text-muted">
                      You can only reset passwords for users whose permissions you already hold.
                    </p>
                    <div>
                      <label className="label req" htmlFor="reset-new-password">
                        New temporary password
                      </label>
                      <input
                        id="reset-new-password"
                        name="password"
                        type={showResetPassword ? "text" : "password"}
                        className="input"
                        placeholder="Minimum 8 characters"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        aria-describedby="reset-password-hint"
                        autoFocus
                      />
                      <button
                        type="button"
                        className="btn btn-sm mt-2"
                        aria-pressed={showResetPassword}
                        aria-controls="reset-new-password"
                        onClick={() => setShowResetPassword((value) => !value)}
                      >
                        {showResetPassword ? "Hide password" : "Show password"}
                      </button>
                      <p id="reset-password-hint" className="mt-1 text-xs text-muted">
                        Use a unique temporary password. It will remain hidden here unless you choose
                        to reveal it, and the user must replace it at their next login.
                      </p>
                    </div>
                  </div>
                </ActionForm>
              </div>
            ) : null}
          </div>
        </ActionModal>
      ) : null}
    </>
  );
}
