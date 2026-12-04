// Builds a map of subject code to full subject name from schedule slot
// descriptions. All schedule slots carry a `description` field populated from
// the imported workbook, which contains the authoritative subject name.
import { prisma } from "@/lib/prisma";

/** Load subject code → full name mappings from schedule slot descriptions. */
export async function loadSubjectNames(): Promise<Map<string, string>> {
  const rows = await prisma.scheduleSlot.findMany({
    distinct: ["subject"],
    select: { subject: true, description: true },
    orderBy: { subject: "asc" },
  });
  const names = new Map<string, string>();
  for (const row of rows) {
    if (row.description && row.description.trim()) {
      names.set(row.subject, row.description.trim());
    }
  }
  return names;
}
