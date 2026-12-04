export type DepartmentDirectoryEntry = {
  id: number;
  code: string;
  name: string;
  members: { id: number; fullName: string }[];
};

export function buildDepartmentDirectory<
  T extends { id: number; fullName: string; departmentId: number | null },
>(
  colleges: { id: number; code: string; name: string }[],
  faculty: T[],
): { departments: DepartmentDirectoryEntry[]; unassigned: T[] } {
  const byId = new Map(colleges.map((college) => [college.id, college]));
  const departments: DepartmentDirectoryEntry[] = colleges.map((college) => ({
    id: college.id,
    code: college.code,
    name: college.name,
    members: [],
  }));
  const byDepartmentId = new Map(departments.map((department) => [department.id, department]));
  const unassigned: T[] = [];

  for (const person of faculty) {
    const department = person.departmentId ? byDepartmentId.get(person.departmentId) : undefined;
    if (!department) {
      unassigned.push(person);
      continue;
    }
    if (byId.has(department.id)) {
      department.members.push({ id: person.id, fullName: person.fullName });
    }
  }

  for (const department of departments) {
    department.members.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }
  unassigned.sort((a, b) => a.fullName.localeCompare(b.fullName));
  return { departments, unassigned };
}
