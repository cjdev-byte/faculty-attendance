import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { formatLong } from "@/lib/dates";
import { ScrollArea } from "../ScrollArea";
import { SortableTable } from "../SortableTable";
import { PersistForm } from "../PersistForm";
import { PageHeader } from "@/components/ui/PageHeader";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ action?: string; page?: string }>;
}) {
  await requirePermission(PERMISSIONS.AUDIT_VIEW);
  const params = await searchParams;
  const page = Math.max(1, Number(params.page) || 1);
  const pageSize = 50;
  const where = params.action
    ? { action: { contains: params.action, mode: "insensitive" as const } }
    : undefined;

  const [total, logs] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      include: { user: true },
      orderBy: { id: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const query = params.action ? `&action=${encodeURIComponent(params.action)}` : "";
  const hasValue = (params.action ?? "").length > 0;
  const clearHref = "/audit";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Audit Log"
        actions={
          <span className="text-sm text-muted">
            {total} entr{total === 1 ? "y" : "ies"}
          </span>
        }
      />

      <PersistForm
        storageKey="fa:filter:audit"
        action="/audit"
        scroll={false}
        className="card"
      >
        <div className="flex items-center gap-2">
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            fill="currentColor"
          >
            <path
              fillRule="evenodd"
              d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z"
              clipRule="evenodd"
            />
          </svg>
          <input
            type="search"
            name="action"
            defaultValue={params.action ?? ""}
            placeholder="Search action..."
            className="input w-full pl-8"
            aria-label="Search action..."
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          <button type="submit" className="btn">
            Search
          </button>
          {hasValue ? (
            <Link scroll={false} href={clearHref} className="btn" title="Clear search">
              Clear
            </Link>
          ) : null}
        </div>
      </PersistForm>

      <ScrollArea className="card" label="Audit log">
        <SortableTable className="data-table" label="Audit log">
          <caption className="visually-hidden">Audit log</caption>
          <thead>
            <tr>
              <th scope="col">
                <button type="button">When</button>
              </th>
              <th scope="col">
                <button type="button">User</button>
              </th>
              <th scope="col">
                <button type="button">Action</button>
              </th>
              <th scope="col">
                <button type="button">Details</button>
              </th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id}>
                <td className="whitespace-nowrap" data-value={log.createdAt.toISOString()}>
                  {formatLong(log.createdAt)}
                </td>
                <td>{log.user?.name ?? "—"}</td>
                <td className="font-mono text-xs">{log.action}</td>
                <td>{log.details}</td>
              </tr>
            ))}
            {logs.length === 0 ? (
              <tr>
                <td colSpan={4} className="text-center text-muted">
                  No audit entries.
                </td>
              </tr>
            ) : null}
          </tbody>
        </SortableTable>
      </ScrollArea>

      <div className="flex items-center justify-between text-sm">
        {page > 1 ? (
          <Link className="btn" scroll={false} href={`/audit?page=${page - 1}${query}`}>
            Previous
          </Link>
        ) : (
          <span />
        )}
        <span className="text-muted">
          Page {page} of {totalPages}
        </span>
        {page < totalPages ? (
          <Link className="btn" scroll={false} href={`/audit?page=${page + 1}${query}`}>
            Next
          </Link>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}
