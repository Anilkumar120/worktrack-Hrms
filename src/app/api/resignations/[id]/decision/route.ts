import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only HR/Admin can review resignations." }, { status: 403 });
  const { id } = await context.params;
  const body = await request.json();
  const status = String(body.decision ?? "");
  const remark = String(body.remark ?? "").trim();
  if (!["APPROVED", "REJECTED"].includes(status) || remark.length < 3) return NextResponse.json({ error: "Choose approve/reject and enter a review remark." }, { status: 400 });
  const existing = await prisma.resignationRequest.findUnique({ where: { id }, include: { user: { select: { role: true } } } });
  if (!existing || existing.status !== "PENDING") return NextResponse.json({ error: "Pending resignation not found." }, { status: 404 });
  if (actor.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(existing.user.role)) return NextResponse.json({ error: "HR can review resignations for Employee, Executive and Manager accounts only." }, { status: 403 });
  if (status === "APPROVED" && existing.plOffsetDays > 0) {
    const year = existing.submittedAt.getUTCFullYear();
    const balance = await prisma.leaveBalance.findUnique({ where: { userId: existing.userId } });
    const reserved = await prisma.leaveRequest.aggregate({ where: { userId: existing.userId, type: "PL", status: { in: ["PENDING", "APPROVED"] } }, _sum: { days: true } });
    const availablePL = Math.max(0, (balance?.plTotal ?? 0) - (reserved._sum.days ?? 0));
    if (existing.plOffsetDays > availablePL) return NextResponse.json({ error: "PL balance changed; the requested notice adjustment can no longer be approved." }, { status: 400 });
    await prisma.leaveBalance.update({ where: { userId: existing.userId }, data: { plTotal: { decrement: existing.plOffsetDays } } });
    await prisma.leaveAccrual.create({ data: { userId: existing.userId, type: "PL_NOTICE_OFFSET", accrualDate: new Date(), days: -existing.plOffsetDays, note: `PL used to offset resignation notice request ${existing.id}` } });
  }
  const updated = await prisma.resignationRequest.update({ where: { id }, data: { status, reviewerId: actor.id, reviewerRemark: remark, ...(body.approvedLastDate ? { approvedLastDate: new Date(`${body.approvedLastDate}T00:00:00.000Z`) } : {}) } });
  await writeAudit(actor.id, `RESIGNATION_${status}`, "ResignationRequest", id, { remark, plOffsetDays: existing.plOffsetDays, approvedLastDate: updated.approvedLastDate?.toISOString() ?? null });
  return NextResponse.json({ ok: true });
}
