import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { completedServiceMonths, getOrCreateLeavePolicy } from "@/lib/leave-policy";
import { writeAudit } from "@/lib/audit";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only HR/Admin can grant compensatory off." }, { status: 403 });
  try {
    const { id } = await context.params;
    const body = await request.json();
    const days = Number(body.days);
    const reason = String(body.reason ?? "").trim();
    if (!Number.isFinite(days) || days <= 0 || days > 30 || !Number.isInteger(days * 2) || !reason || reason.length < 5) {
      return NextResponse.json({ error: "Enter Comp-off days between 0.5 and 30 and a reason of at least 5 characters." }, { status: 400 });
    }
    const target = await prisma.user.findUnique({ where: { id }, select: { id: true, employeeId: true, role: true, isActive: true, joiningDate: true } });
    if (!target || !target.isActive) return NextResponse.json({ error: "Active employee not found." }, { status: 404 });
    if (target.role === "SUPER_ADMIN" || (actor.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(target.role))) {
      return NextResponse.json({ error: "You cannot grant Comp-off to this account." }, { status: 403 });
    }
    const year = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", year: "numeric" }).format(new Date()));
    const policy = await getOrCreateLeavePolicy(year);
    const rhEligible = completedServiceMonths(target.joiningDate, new Date()) >= policy.rhEligibilityMonths;
    if (!policy.compOffEnabled) return NextResponse.json({ error: "Compensatory Off is disabled in the current annual policy." }, { status: 403 });

    const balance = await prisma.leaveBalance.upsert({
      where: { userId: id },
      create: { userId: id, year, rhTotal: rhEligible ? policy.rhAnnualQuota : 0, plTotal: 0, flTotal: policy.flAnnualQuota, compOffTotal: 0, rhGranted: rhEligible },
      update: {},
    });
    if (balance.year !== year) {
      await prisma.leaveBalance.update({
        where: { userId: id },
        data: { year, rhTotal: rhEligible ? policy.rhAnnualQuota : 0, rhGranted: rhEligible, flTotal: policy.flAnnualQuota },
      });
    }
    await prisma.$transaction([
      prisma.leaveBalance.update({ where: { userId: id }, data: { compOffTotal: { increment: days } } }),
      prisma.leaveAccrual.create({ data: { userId: id, type: "COMP_OFF", accrualDate: new Date(), days, note: reason } }),
    ]);
    await writeAudit(actor.id, "COMP_OFF_GRANTED", "User", id, { employeeId: target.employeeId, days, reason });
    return NextResponse.json({ ok: true, grantedDays: days });
  } catch (error) {
    console.error("grant-comp-off", error);
    return NextResponse.json({ error: "Unable to grant Comp-off." }, { status: 500 });
  }
}
