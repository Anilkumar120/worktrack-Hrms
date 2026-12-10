import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { indiaDateKey, indiaMinutes } from "@/lib/dates";
import { addCalendarMonths, completedServiceMonths, getOrCreateLeavePolicy } from "@/lib/leave-policy";
import { writeAudit } from "@/lib/audit";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const todayKey = indiaDateKey();
    const [year, month, day] = todayKey.split("-").map(Number);
    const policy = await getOrCreateLeavePolicy(year);
    await getOrCreateLeavePolicy(year + 1); // Prepare next calendar year's leave policy from the previous year.
    const nowMinutes = indiaMinutes(new Date());
    const [accrualHour, accrualMinute] = policy.plAccrualTime.split(":").map(Number);
    const due = day >= policy.plAccrualDay && nowMinutes >= accrualHour * 60 + accrualMinute;
    const employees = await prisma.user.findMany({ where: { isActive: true, role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } }, select: { id: true, joiningDate: true } });
    let accrued = 0;
    let reset = 0;
    let rhGranted = 0;
    for (const employee of employees) {
      const currentBalance = await prisma.leaveBalance.findUnique({ where: { userId: employee.id } });
      const eligibleForRh = completedServiceMonths(employee.joiningDate, new Date()) >= policy.rhEligibilityMonths;
      if (!currentBalance || currentBalance.year !== year) {
        await prisma.leaveBalance.upsert({
          where: { userId: employee.id },
          create: { userId: employee.id, year, rhTotal: eligibleForRh ? policy.rhAnnualQuota : 0, plTotal: 0, flTotal: policy.flAnnualQuota, compOffTotal: 0, rhGranted: eligibleForRh },
          // PL is an earned balance: carry it forward between calendar years.
          update: { year, rhTotal: eligibleForRh ? policy.rhAnnualQuota : 0, flTotal: policy.flAnnualQuota, rhGranted: eligibleForRh },
        });
        reset += 1;
      } else if (eligibleForRh && !currentBalance.rhGranted) {
        await prisma.leaveBalance.update({ where: { userId: employee.id }, data: { rhTotal: policy.rhAnnualQuota, rhGranted: true } });
        await writeAudit(null, "RH_LEAVE_ELIGIBILITY_GRANTED", "User", employee.id, { serviceMonths: completedServiceMonths(employee.joiningDate, new Date()), quota: policy.rhAnnualQuota });
        rhGranted += 1;
      }
      if (!due || !employee.joiningDate || addCalendarMonths(employee.joiningDate, 1) > new Date()) continue;
      const accrualDate = new Date(`${year}-${String(month).padStart(2, "0")}-${String(policy.plAccrualDay).padStart(2, "0")}T00:00:00.000Z`);
      if (accrualDate.getUTCMonth() !== month - 1) continue;
      try {
        await prisma.$transaction([
          prisma.leaveAccrual.create({ data: { userId: employee.id, type: "PL", accrualDate, days: policy.plMonthlyAccrual, note: `Monthly PL accrual for ${todayKey.slice(0, 7)}` } }),
          prisma.leaveBalance.update({ where: { userId: employee.id }, data: { plTotal: { increment: policy.plMonthlyAccrual } } }),
        ]);
        await writeAudit(null, "PL_LEAVE_ACCRUED", "User", employee.id, { month: todayKey.slice(0, 7), days: policy.plMonthlyAccrual });
        accrued += 1;
      } catch (error: any) {
        if (error?.code !== "P2002") throw error;
      }
    }
    return NextResponse.json({ ok: true, date: todayKey, due, employeesChecked: employees.length, employeesAccrued: accrued, yearlyBalancesReset: reset, rhEligibilityGrants: rhGranted });
  } catch (error) {
    console.error("accrue-leave", error);
    return NextResponse.json({ error: "Unable to accrue PL balances." }, { status: 500 });
  }
}
