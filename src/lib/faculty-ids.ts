/** Stable query-string value for the current sheet's faculty ids. */
export function facultyIdsParam(ids: readonly number[]): string {
  return Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0)))
    .sort((a, b) => a - b)
    .join(",");
}
