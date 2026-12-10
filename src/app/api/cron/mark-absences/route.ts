import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { indiaDateKey, dateFromIndiaKey } from "@/lib/dates";
import { writeAudit } from "@/lib/audit";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const previous = dateFromIndiaKey(indiaDateKey());
    previous.setUTCDate(previous.getUTCDate() - 1);
    const workDate = new Date(`${previous.toISOString().slice(0, 10)}T00:00:00.000Z`);
    // Sunday is treated as the weekly off in this starter configuration.
    if (workDate.getUTCDay() === 0) return NextResponse.json({ ok: true, markedAbsent: 0, message: "Weekly off; no absences marked." });
    const companyHoliday = await prisma.companyHoliday.findUnique({ where: { date: workDate }, select: { id: true, name: true } });
    if (companyHoliday) return NextResponse.json({ ok: true, markedAbsent: 0, message: `Company holiday: ${companyHoliday.name}.` });

    const employees = await prisma.user.findMany({ where: { isActive: true, role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } }, select: { id: true } });
    let markedAbsent = 0;
    for (const employee of employees) {
      const [attendance, approvedLeave] = await Promise.all([
        prisma.attendance.findUnique({ where: { userId_workDate: { userId: employee.id, workDate } } }),
        prisma.leaveRequest.findFirst({ where: { userId: employee.id, status: "APPROVED", startDate: { lte: workDate }, endDate: { gte: workDate } }, select: { id: true } }),
      ]);
      if (!attendance && !approvedLeave) {
        try {
          const absent = await prisma.attendance.create({ data: { userId: employee.id, workDate, status: "ABSENT" } });
          await writeAudit(null, "ATTENDANCE_MARKED_ABSENT", "Attendance", absent.id, { workDate: workDate.toISOString().slice(0, 10) });
          markedAbsent += 1;
        } catch (error: any) {
          if (error?.code !== "P2002") throw error;
        }
      }
    }
    return NextResponse.json({ ok: true, workDate: workDate.toISOString().slice(0, 10), employeesChecked: employees.length, markedAbsent });
  } catch (error) {
    console.error("mark-absences", error);
    return NextResponse.json({ error: "Unable to mark absences." }, { status: 500 });
  }
}
