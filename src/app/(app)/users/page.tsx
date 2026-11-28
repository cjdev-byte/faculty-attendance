import { requirePermission, hasPermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { ActionForm, ActionButton } from "../ActionForm";
import {
  createRole,
  createUser,
  updateRolePermissions,
  deleteRole,
} from "./actions";
import { UsersTable } from "./UsersTable";

export default async function UsersPage() {
  const actor = await requirePermission(PERMISSIONS.USERS_VIEW);
  const canManageUsers = hasPermission(actor, PERMISSIONS.USERS_MANAGE);
  const canManageRoles = hasPermission(actor, PERMISSIONS.ROLES_MANAGE);

  const [users, roles, permissions] = await Promise.all([
    prisma.user.findMany({
      include: { userRoles: { include: { role: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.role.findMany({
      include: { rolePermissions: { include: { permission: true } } },
      orderBy: { name: "asc" },
    }),
    prisma.permission.findMany({ orderBy: { name: "asc" } }),
  ]);

  const grouped = new Map<string, typeof permissions>();
  for (const p of permissions) {
    const group = p.name.split(".")[0];
    const list = grouped.get(group) ?? [];
    list.push(p);
    grouped.set(group, list);
  }

  const canGrant = (name: string) => actor.permissions.includes(name);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Users and Roles</h1>
        <p className="page-subtitle">
          Manage accounts, role assignments and role permissions for this system.
        </p>
      </div>

      {canManageUsers ? (
        <section className="card">
          <h2 className="mb-3 section-title">Create user</h2>
          <ActionForm action={createUser} submitLabel="Create user" resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label req" htmlFor="uname">
                  Full name
                </label>
                <input id="uname" name="name" className="input" required />
              </div>
              <div>
                <label className="label req" htmlFor="uusername">
                  Username
                </label>
                <input id="uusername" name="username" className="input" required />
              </div>
              <div>
                <label className="label req" htmlFor="upassword">
                  Temporary password
                </label>
                <input id="upassword" name="password" type="text" className="input" required />
              </div>
            </div>
            <fieldset className="mt-3">
              <legend className="label">Roles</legend>
              <div className="flex flex-wrap gap-3">
                {roles.map((role) => (
                  <label key={role.id} className="flex items-center gap-1 text-sm">
                    <input type="checkbox" name="roleIds" value={role.id} />
                    {role.name}
                  </label>
                ))}
              </div>
            </fieldset>
          </ActionForm>
        </section>
      ) : null}

      <section className="card">
        <h2 className="mb-3 section-title">Users ({users.length})</h2>
        <UsersTable users={users} roles={roles} canManageUsers={canManageUsers} />
      </section>

      {canManageRoles ? (
        <section className="card">
          <h2 className="mb-3 section-title">Create role</h2>
          <ActionForm action={createRole} submitLabel="Create role" resetOnSuccess>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label req" htmlFor="rname">
                  Role name
                </label>
                <input id="rname" name="name" className="input" required />
              </div>
              <div>
                <label className="label" htmlFor="rdesc">
                  Description
                </label>
                <input id="rdesc" name="description" className="input" />
              </div>
            </div>
            <div className="mt-3 space-y-2">
              {Array.from(grouped.entries()).map(([group, list]) => (
                <fieldset key={group}>
                  <legend className="text-xs font-semibold uppercase text-muted">{group}</legend>
                  <div className="flex flex-wrap gap-3">
                    {list.map((p) => (
                      <label key={p.id} className="flex items-center gap-1 text-xs">
                        <input type="checkbox" name="permissionIds" value={p.id} />
                        {p.name}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
            </div>
          </ActionForm>
        </section>
      ) : null}

      <section className="card space-y-4">
        <h2 className="section-title">Roles ({roles.length})</h2>
        {roles.map((role) => (
          <div key={role.id} className="rounded-lg border border-line p-3">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <p className="font-semibold">
                  {role.name} {!role.canDelete ? <span className="text-xs text-muted">(protected)</span> : null}
                </p>
                <p className="text-xs text-muted">{role.description}</p>
              </div>
              {canManageRoles && role.canDelete ? (
                <ActionButton
                  action={deleteRole}
                  label="Delete role"
                  variant="danger"
                  fields={{ roleId: role.id }}
                  confirm={`Delete role ${role.name}?`}
                />
              ) : null}
            </div>
            {canManageRoles ? (
              <ActionForm action={updateRolePermissions} submitLabel="Save permissions">
                <input type="hidden" name="roleId" value={role.id} />
                <div className="space-y-2">
                  {Array.from(grouped.entries()).map(([group, list]) => (
                    <fieldset key={group}>
                      <legend className="text-xs font-semibold uppercase text-muted">{group}</legend>
                      <div className="flex flex-wrap gap-3">
                        {list.map((p) => {
                          const assigned = role.rolePermissions.some(
                            (rp) => rp.permissionId === p.id,
                          );
                          const grantable = canGrant(p.name);
                          if (!grantable) {
                            return assigned ? (
                              <span key={p.id} className="text-xs text-muted">
                                {p.name}
                                <input type="hidden" name="permissionIds" value={p.id} />
                              </span>
                            ) : null;
                          }
                          return (
                            <label key={p.id} className="flex items-center gap-1 text-xs">
                              <input
                                type="checkbox"
                                name="permissionIds"
                                value={p.id}
                                defaultChecked={assigned}
                              />
                              {p.name}
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  ))}
                </div>
              </ActionForm>
            ) : (
              <p className="text-xs text-muted">
                {role.rolePermissions.map((rp) => rp.permission.name).join(", ")}
              </p>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
