export type MilestoneEmployee = {
  id: string;
  employeeId: string;
  name: string;
  department?: string | null;
  designation?: string | null;
  email?: string | null;
  managerId?: string | null;
  dateOfBirth?: Date | string | null;
  joiningDate?: Date | string | null;
  employmentStatus?: string | null;
  isActive?: boolean;
};

export type MilestoneEvent = {
  id: string;
  userId: string;
  employeeId: string;
  name: string;
  department: string | null;
  designation: string | null;
  type: "BIRTHDAY" | "WORK_ANNIVERSARY" | "RETIREMENT";
  title: string;
  eventDate: string;
  daysUntil: number;
  years?: number;
};

const DAY_MS = 86_400_000;
const pad = (value: number) => String(value).padStart(2, "0");

export function utcDateKey(date: Date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function parseDateKey(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return utcDateKey(date);
}

function dateAt(year: number, month: number, day: number) {
  // Treat 29 February birthdays/anniversaries as 28 February in non-leap years.
  const safeDay = month === 2 && day === 29 && new Date(Date.UTC(year, 1, 29)).getUTCMonth() !== 1 ? 28 : day;
  return new Date(Date.UTC(year, month - 1, safeDay));
}

export function daysBetween(fromKey: string, toKey: string) {
  return Math.round((Date.parse(`${toKey}T00:00:00.000Z`) - Date.parse(`${fromKey}T00:00:00.000Z`)) / DAY_MS);
}

function nextAnnualDate(month: number, day: number, todayKey: string) {
  const today = new Date(`${todayKey}T00:00:00.000Z`);
  let candidate = dateAt(today.getUTCFullYear(), month, day);
  if (utcDateKey(candidate) < todayKey) candidate = dateAt(today.getUTCFullYear() + 1, month, day);
  return utcDateKey(candidate);
}

function addYears(date: Date, years: number) {
  return dateAt(date.getUTCFullYear() + years, date.getUTCMonth() + 1, date.getUTCDate());
}

export function buildUpcomingMilestones(
  employees: MilestoneEmployee[],
  todayKey: string,
  retirementAgeYears = 58,
  lookAheadDays = 30,
): MilestoneEvent[] {
  const events: MilestoneEvent[] = [];
  for (const employee of employees) {
    if (employee.isActive === false || employee.employmentStatus === "RETIRED") continue;
    const base = {
      userId: employee.id,
      employeeId: employee.employeeId,
      name: employee.name,
      department: employee.department ?? null,
      designation: employee.designation ?? null,
    };
    const dobKey = parseDateKey(employee.dateOfBirth);
    const joiningKey = parseDateKey(employee.joiningDate);

    if (dobKey) {
      const dob = new Date(`${dobKey}T00:00:00.000Z`);
      const birthdayKey = nextAnnualDate(dob.getUTCMonth() + 1, dob.getUTCDate(), todayKey);
      const birthdayDays = daysBetween(todayKey, birthdayKey);
      if (birthdayDays <= lookAheadDays) events.push({ ...base, id: `${employee.id}:BIRTHDAY:${birthdayKey}`, type: "BIRTHDAY", title: birthdayDays === 0 ? "Birthday today" : "Upcoming birthday", eventDate: birthdayKey, daysUntil: birthdayDays });

      const retirementDate = addYears(dob, retirementAgeYears);
      const retirementKey = utcDateKey(retirementDate);
      const retirementDays = daysBetween(todayKey, retirementKey);
      if (retirementDays <= 90) {
        events.push({ ...base, id: `${employee.id}:RETIREMENT:${retirementKey}`, type: "RETIREMENT", title: retirementDays < 0 ? "Retirement age reached · HR review" : retirementDays === 0 ? "Retirement eligibility today" : "Upcoming retirement eligibility", eventDate: retirementKey, daysUntil: retirementDays, years: retirementAgeYears });
      }
    }

    if (joiningKey) {
      const joining = new Date(`${joiningKey}T00:00:00.000Z`);
      const anniversaryKey = nextAnnualDate(joining.getUTCMonth() + 1, joining.getUTCDate(), todayKey);
      const years = Number(anniversaryKey.slice(0, 4)) - joining.getUTCFullYear();
      const anniversaryDays = daysBetween(todayKey, anniversaryKey);
      if (years >= 1 && anniversaryDays <= lookAheadDays) {
        events.push({ ...base, id: `${employee.id}:WORK_ANNIVERSARY:${anniversaryKey}`, type: "WORK_ANNIVERSARY", title: anniversaryDays === 0 ? `${years}-year work anniversary today` : `Upcoming ${years}-year work anniversary`, eventDate: anniversaryKey, daysUntil: anniversaryDays, years });
      }
    }
  }
  return events.sort((a, b) => a.daysUntil - b.daysUntil || a.name.localeCompare(b.name));
}

export function eventDateForCurrentYear(value: Date | string, year: number) {
  const key = parseDateKey(value);
  if (!key) return null;
  const date = new Date(`${key}T00:00:00.000Z`);
  return utcDateKey(dateAt(year, date.getUTCMonth() + 1, date.getUTCDate()));
}

export function retirementDateFor(value: Date | string, ageYears: number) {
  const key = parseDateKey(value);
  if (!key) return null;
  return utcDateKey(addYears(new Date(`${key}T00:00:00.000Z`), ageYears));
}
