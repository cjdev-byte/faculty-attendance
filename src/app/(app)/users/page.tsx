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
import { PageHeader } from "@/components/ui/PageHeader";

export default async function UsersPage() {
  const actor = await requirePermission(PERMISSIONS.USERS_VIEW);
  const canManageUsers = hasPermission(actor, PERMISSIONS.USERS_MANAGE);
  const canManageRoles = hasPermission(actor, PERMISSIONS.ROLES_MANAGE);

  const [users, roles, permissions] = await Promise.all([
    prisma.user.findMany({
      // Only send the columns the client table needs. Full Prisma rows would
      // serialize passwordHash into the RSC payload.
      select: {
        id: true,
        name: true,
        username: true,
        active: true,
        mustChangePassword: true,
        userRoles: { select: { role: { select: { id: true, name: true } } } },
      },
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
      <PageHeader
        title="Users and Roles"
        subtitle="Manage accounts, role assignments and role permissions for this system."
      />

      {canManageUsers ? (
        <section className="card">
          <h2 className="mb-3 section-title">Create user</h2>
          <ActionForm
            action={createUser}
            submitLabel="Create user"
            pendingLabel="Creating user…"
            resetOnSuccess
          >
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
                <input
                  id="upassword"
                  name="password"
                  type="password"
                  className="input"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  aria-describedby="create-password-hint"
                />
                <p id="create-password-hint" className="mt-1 text-xs text-muted">
                  Minimum 8 characters. The user must change it at their first login.
                </p>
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
          <ActionForm
            action={createRole}
            submitLabel="Create role"
            pendingLabel="Creating role…"
            resetOnSuccess
          >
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
                  pendingLabel="Deleting role…"
                />
              ) : null}
            </div>
            {canManageRoles ? (
              <ActionForm
                action={updateRolePermissions}
                submitLabel="Save permissions"
                pendingLabel="Saving permissions…"
              >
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
