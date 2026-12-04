import { PrismaClient } from "@prisma/client";

async function main() {
  const url = "postgresql://postgres:postgres@localhost:5432/faculty_attendance_isolated?schema=public";
  const db = new PrismaClient({ datasources: { db: { url } } });
  const row = await db.solidFacultySnapshot.findFirst({ orderBy: { id: "desc" } });
  const payload = row!.payload as any;
  console.log("reliable", row!.reliable, "entries", payload.entries.length);
  for (const p of payload.programs ?? []) console.log(p.programCode, p.program, p.counts);
  await db.$disconnect();
}
void main();
