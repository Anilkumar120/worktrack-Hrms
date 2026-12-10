import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";
import { sendEmailNotice } from "@/lib/notifications";
import { getOrCreateLeavePolicy } from "@/lib/leave-policy";

function addDays(date: Date, days: number) { const result = new Date(date); result.setUTCDate(result.getUTCDate() + days); return result; }
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const reason = String(body.reason ?? "").trim();
    if (reason.length < 10) return NextResponse.json({ error: "Please provide a resignation reason of at least 10 characters." }, { status: 400 });
    const activeRequest = await prisma.resignationRequest.findFirst({ where: { userId: user.id, status: { in: ["PENDING", "APPROVED"] } } });
    if (activeRequest) return NextResponse.json({ error: "You already have an active resignation request." }, { status: 409 });
    const policy = await getOrCreateLeavePolicy(new Date().getFullYear());
    const minNoticeDays = policy.minNoticeDays;
    const plOffsetDays = Number(body.plOffsetDays ?? 0);
    if (!Number.isFinite(plOffsetDays) || plOffsetDays < 0 || plOffsetDays > 30 || (plOffsetDays > 0 && !policy.allowPlNoticeOffset)) return NextResponse.json({ error: "PL cannot be used to offset notice under the current company policy." }, { status: 400 });
    if (plOffsetDays > 0) {
      const year = new Date().getFullYear();
      const balance = await prisma.leaveBalance.findUnique({ where: { userId: user.id } });
      const [reservedLeaves, existingOffsets] = await Promise.all([
        prisma.leaveRequest.aggregate({ where: { userId: user.id, type: "PL", status: { in: ["PENDING", "APPROVED"] } }, _sum: { days: true } }),
        prisma.resignationRequest.aggregate({ where: { userId: user.id, status: "PENDING" }, _sum: { plOffsetDays: true } }),
      ]);
      const availablePL = Math.max(0, (balance?.plTotal ?? 0) - (reservedLeaves._sum.days ?? 0) - (existingOffsets._sum.plOffsetDays ?? 0));
      if (plOffsetDays > availablePL) return NextResponse.json({ error: `Only ${availablePL} PL day(s) are available for notice adjustment.` }, { status: 400 });
    }
    const effectiveNoticeDays = Math.max(0, minNoticeDays - plOffsetDays);
    const earliestDate = addDays(new Date(), effectiveNoticeDays);
    const requestedDate = body.requestedLastDate ? new Date(`${body.requestedLastDate}T00:00:00.000Z`) : earliestDate;
    if (Number.isNaN(requestedDate.getTime()) || requestedDate < new Date(`${earliestDate.toISOString().slice(0, 10)}T00:00:00.000Z`)) return NextResponse.json({ error: `The requested last working date must include at least ${effectiveNoticeDays} notice day(s) after the approved PL adjustment.` }, { status: 400 });
    const resignation = await prisma.resignationRequest.create({ data: { userId: user.id, reason, requestedLastDate: requestedDate, plOffsetDays } });
    await writeAudit(user.id, "RESIGNATION_SUBMITTED", "ResignationRequest", resignation.id, { requestedLastDate: requestedDate.toISOString().slice(0, 10), plOffsetDays });
    const hrUsers = await prisma.user.findMany({ where: { isActive: true, role: { in: ["HR", "ADMIN", "SUPER_ADMIN"] } }, select: { email: true } });
    await Promise.all(hrUsers.filter((item) => item.email).map((item) => sendEmailNotice(item.email!, `Resignation submitted: ${user.employeeId}`, `${user.name} (${user.employeeId}) submitted a resignation request. Please review it in WorkTrack.`).catch((error) => console.error("resignation-email", error))));
    return NextResponse.json({ ok: true, resignation }, { status: 201 });
  } catch (error) {
    console.error("resignation-submit", error);
    return NextResponse.json({ error: "Unable to submit resignation." }, { status: 500 });
  }
}
export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const resignations = await prisma.resignationRequest.findMany({ where: actor.role === "HR" ? { user: { is: { role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } } } } : actor.role === "ADMIN" || actor.role === "SUPER_ADMIN" ? {} : { userId: actor.id }, include: { user: { select: { name: true, employeeId: true, department: true } } }, orderBy: { createdAt: "desc" }, take: 100 });
  return NextResponse.json({ resignations });
}
