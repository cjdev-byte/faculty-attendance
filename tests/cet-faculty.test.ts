import { describe, expect, it } from "vitest";
import {
  cetFacultySlotWhere,
  cetFacultyWhere,
  facultyWhereForDepartment,
  filterCetFaculty,
  filterCetFacultySlots,
  isCetFaculty,
  slotWhereForFacultyDepartment,
} from "@/lib/cet-faculty";

const cet = {
  id: 1,
  fullName: "Claver, Priscilla",
  departmentId: 1,
  department: { code: "CET", name: "College of Engineering and Technology" },
};
const nonCet = {
  id: 2,
  fullName: "Reyes, Analyn",
  departmentId: 2,
  department: { code: "CBE", name: "College of Business Education" },
};
const unassigned = {
  id: 3,
  fullName: "Santos, Maria",
  departmentId: null,
  department: null,
};

describe("authoritative CET faculty membership", () => {
  it("accepts only an official CET department assignment", () => {
    expect(isCetFaculty(cet)).toBe(true);
    expect(isCetFaculty({ department: { code: "cet" } })).toBe(true);
    expect(isCetFaculty({ department: { code: " CET " } })).toBe(true);
    expect(isCetFaculty({ departmentCode: "CET" })).toBe(true);
  });

  it("excludes other departments, unassigned faculty, and missing rows", () => {
    expect(isCetFaculty(nonCet)).toBe(false);
    expect(isCetFaculty(unassigned)).toBe(false);
    expect(isCetFaculty({ department: null })).toBe(false);
    expect(isCetFaculty({ departmentCode: null })).toBe(false);
    expect(isCetFaculty(null)).toBe(false);
    expect(isCetFaculty(undefined)).toBe(false);
  });

  it("filters a roster list through the same membership predicate", () => {
    expect(filterCetFaculty([cet, nonCet, unassigned]).map((f) => f.id)).toEqual([cet.id]);
  });

  it("filters schedule slots by the faculty roster, not the subject/program", () => {
    const cetTeachingNonCetSubject = {
      id: 10,
      faculty: cet,
      course: { code: "BUS", college: { code: "CBE" } },
    };
    const nonCetTeachingCetSubject = {
      id: 11,
      faculty: nonCet,
      course: { code: "BSIT", college: { code: "CET" } },
    };
    const slotWithoutFaculty = { id: 12, faculty: null, course: { code: "BSIT" } };

    expect(
      filterCetFacultySlots([
        cetTeachingNonCetSubject,
        nonCetTeachingCetSubject,
        slotWithoutFaculty,
      ]).map((slot) => slot.id),
    ).toEqual([cetTeachingNonCetSubject.id]);
  });

  it("shares the same Prisma where fragments across modules", () => {
    expect(facultyWhereForDepartment("cet")).toEqual({ department: { code: "CET" } });
    expect(facultyWhereForDepartment("cbe")).toEqual({ department: { code: "CBE" } });
    expect(facultyWhereForDepartment("unassigned")).toEqual({ departmentId: null });
    expect(facultyWhereForDepartment("")).toEqual({});
    expect(slotWhereForFacultyDepartment("cet")).toEqual({
      faculty: { department: { code: "CET" } },
    });
    expect(cetFacultyWhere()).toEqual({ department: { code: "CET" } });
    expect(cetFacultySlotWhere()).toEqual({ faculty: { department: { code: "CET" } } });
  });

  it("updates membership immediately when the department assignment changes", () => {
    const faculty = {
      id: 20,
      fullName: "Movable, Pat",
      departmentId: 2,
      department: { code: "CBE", name: "College of Business Education" },
    };
    const slots = [{ id: 30, faculty, course: { code: "BSIT" } }];

    expect(filterCetFaculty([faculty])).toEqual([]);
    expect(filterCetFacultySlots(slots)).toEqual([]);

    faculty.departmentId = 1;
    faculty.department = { code: "CET", name: "College of Engineering and Technology" };

    expect(filterCetFaculty([faculty])).toEqual([faculty]);
    expect(filterCetFacultySlots(slots)).toEqual(slots);
  });
});
