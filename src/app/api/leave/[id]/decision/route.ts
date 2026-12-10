import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canApprove, canReviewEmployee } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";
import { getOrCreateLeavePolicy } from "@/lib/leave-policy";
import { sendPushToUser } from "@/lib/push";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canApprove(actor.role)) return NextResponse.json({ error: "You cannot approve leave." }, { status: 403 });
  try {
    const { id } = await context.params;
    const body = await request.json();
    const decision = String(body.decision ?? "");
    const remark = String(body.remark ?? "").trim();
    if (!["APPROVED", "REJECTED"].includes(decision) || !remark) return NextResponse.json({ error: "Choose approve/reject and enter a remark." }, { status: 400 });
    const leave = await prisma.leaveRequest.findUnique({ where: { id } });
    if (!leave) return NextResponse.json({ error: "Leave request not found." }, { status: 404 });
    if (!(await canReviewEmployee(actor, leave.userId))) return NextResponse.json({ error: "This employee is not assigned to you." }, { status: 403 });
    if (leave.status !== "PENDING") return NextResponse.json({ error: "This leave request has already been reviewed." }, { status: 409 });
    if (decision === "APPROVED") {
      const year = leave.startDate.getUTCFullYear();
      const policy = await getOrCreateLeavePolicy(year);
      const balance = await prisma.leaveBalance.upsert({
        where: { userId: leave.userId },
        create: { userId: leave.userId, year, rhTotal: policy.rhAnnualQuota, plTotal: 0, flTotal: policy.flAnnualQuota, compOffTotal: 0 },
        update: {},
      });
      const currentBalance = balance.year === year ? balance : await prisma.leaveBalance.update({ where: { userId: leave.userId }, data: { year, rhTotal: policy.rhAnnualQuota, flTotal: policy.flAnnualQuota } });
      const quota = leave.type === "RH" ? currentBalance.rhTotal : leave.type === "PL" ? currentBalance.plTotal : leave.type === "FL" ? currentBalance.flTotal : currentBalance.compOffTotal;
      const used = await prisma.leaveRequest.aggregate({
        where: { userId: leave.userId, type: leave.type, status: "APPROVED", id: { not: leave.id }, ...(["PL", "COMP_OFF"].includes(leave.type) ? {} : { startDate: { gte: new Date(`${year}-01-01T00:00:00.000Z`), lt: new Date(`${year + 1}-01-01T00:00:00.000Z`) } }) },
        _sum: { days: true },
      });
      if ((used._sum.days ?? 0) + leave.days > quota) return NextResponse.json({ error: `Cannot approve: ${leave.type} leave quota would be exceeded.` }, { status: 400 });
    }
    await prisma.leaveRequest.update({ where: { id }, data: { status: decision, reviewerId: actor.id, reviewerRemark: remark } });
    await writeAudit(actor.id, `LEAVE_${decision}`, "LeaveRequest", id, { remark });
    await sendPushToUser(leave.userId, `Leave ${decision.toLowerCase()}`, `${leave.type} leave request was ${decision.toLowerCase()}.`, { screen: "leave", requestId: id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("leave-decision", error);
    return NextResponse.json({ error: "Unable to review leave request." }, { status: 500 });
  }
}
