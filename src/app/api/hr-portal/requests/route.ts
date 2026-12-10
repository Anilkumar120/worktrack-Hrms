import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { canReviewEmployee } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";
import { indiaDateKey, indiaMinutes } from "@/lib/dates";

const REQUEST_TYPES = ["TOUR_OD", "COMP_OFF_EARN", "ATTENDANCE_REGULARIZE", "LWP_F_REGULARIZE", "PL_F_REGULARIZE"] as const;
const dateOnly = (value: unknown) => {
  const text = String(value ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};
const parseIndiaDateTime = (value: unknown) => {
  const text = String(value ?? "");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return null;
  const date = new Date(`${text}:00+05:30`);
  return Number.isNaN(date.getTime()) ? null : date;
};

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const where = actor.role === "HR"
    ? { user: { is: { role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } } } }
    : actor.role === "ADMIN" || actor.role === "SUPER_ADMIN"
      ? {}
      : actor.role === "MANAGER"
      ? { OR: [{ userId: actor.id }, { user: { is: { managerId: actor.id } } }] }
      : { userId: actor.id };
  const requests = await prisma.employeeServiceRequest.findMany({
    where,
    include: { user: { select: { id: true, name: true, employeeId: true, department: true, designation: true, managerId: true } }, reviewer: { select: { name: true, employeeId: true } } },
    orderBy: { createdAt: "desc" }, take: 300,
  });
  return NextResponse.json({ requests });
}

export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const type = String(body.type ?? "").toUpperCase();
    const startDate = dateOnly(body.startDate);
    const endDate = body.endDate ? dateOnly(body.endDate) : startDate;
    const reason = String(body.reason ?? "").trim();
    const requestedCheckInAt = type === "ATTENDANCE_REGULARIZE" ? parseIndiaDateTime(body.requestedCheckInAt) : null;
    const requestedCheckOutAt = type === "ATTENDANCE_REGULARIZE" ? parseIndiaDateTime(body.requestedCheckOutAt) : null;
    if (!REQUEST_TYPES.includes(type as typeof REQUEST_TYPES[number]) || !startDate || !endDate || endDate < startDate || reason.length < 5 || reason.length > 1000) {
      return NextResponse.json({ error: "Select a valid request type and dates, and provide a reason of at least 5 characters." }, { status: 400 });
    }
    const targetUserId = actor.id;
    const days = Math.floor((endDate.getTime() - startDate.getTime()) / 86400000) + 1;
    if (days > 30) return NextResponse.json({ error: "A request cannot exceed 30 calendar days." }, { status: 400 });
    if (type === "ATTENDANCE_REGULARIZE" && (!requestedCheckInAt || !requestedCheckOutAt || days !== 1 || requestedCheckOutAt <= requestedCheckInAt || requestedCheckInAt > new Date() || requestedCheckOutAt > new Date() || indiaDateKey(requestedCheckInAt) !== String(body.startDate) || indiaDateKey(requestedCheckOutAt) !== String(body.startDate))) return NextResponse.json({ error: "Attendance regularization needs one past/current date and valid India-time check-in/check-out values." }, { status: 400 });
    if (["COMP_OFF_EARN", "ATTENDANCE_REGULARIZE", "LWP_F_REGULARIZE", "PL_F_REGULARIZE"].includes(type) && (startDate > new Date() || endDate > new Date())) return NextResponse.json({ error: "Worked/attendance correction dates cannot be in the future." }, { status: 400 });
    const item = await prisma.employeeServiceRequest.create({ data: { userId: targetUserId, type, startDate, endDate, days, requestedCheckInAt, requestedCheckOutAt, reason } });
    await writeAudit(actor.id, "HR_SERVICE_REQUEST_SUBMITTED", "EmployeeServiceRequest", item.id, { type, days });
    return NextResponse.json({ ok: true, request: item }, { status: 201 });
  } catch (error) {
    console.error("hr-portal-request-create", error);
    return NextResponse.json({ error: "Unable to submit HR service request." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"].includes(actor.role)) return NextResponse.json({ error: "Only HR, Admin or the assigned Manager can review requests." }, { status: 403 });
  try {
    const body = await request.json();
    const id = String(body.id ?? "");
    const status = String(body.status ?? "").toUpperCase();
    const reviewerRemark = String(body.reviewerRemark ?? "").trim();
    if (!id || !["APPROVED", "REJECTED"].includes(status) || reviewerRemark.length < 3) return NextResponse.json({ error: "Provide a request, decision and review remark (at least 3 characters)." }, { status: 400 });
    const item = await prisma.employeeServiceRequest.findUnique({ where: { id }, include: { user: true } });
    if (!item) return NextResponse.json({ error: "Request not found." }, { status: 404 });
    if (actor.role === "MANAGER" && item.type === "COMP_OFF_EARN") return NextResponse.json({ error: "Only HR/Admin can approve Comp-off earning requests." }, { status: 403 });
    if (item.status !== "PENDING") return NextResponse.json({ error: "This request has already been reviewed." }, { status: 409 });
    if (!await canReviewEmployee(actor, item.userId)) return NextResponse.json({ error: "You can review only requests from your assigned team." }, { status: 403 });
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.employeeServiceRequest.update({ where: { id }, data: { status, reviewerId: actor.id, reviewerRemark, reviewedAt: new Date() } });
      if (status === "APPROVED" && item.type === "COMP_OFF_EARN") {
        const year = item.startDate.getUTCFullYear();
        const balance = await tx.leaveBalance.findUnique({ where: { userId: item.userId } });
        if (balance) await tx.leaveBalance.update({ where: { userId: item.userId }, data: { compOffTotal: { increment: item.days } } });
        else await tx.leaveBalance.create({ data: { userId: item.userId, year, rhTotal: 0, plTotal: 0, flTotal: 0, compOffTotal: item.days } });
      }
      if (status === "APPROVED" && ["TOUR_OD", "ATTENDANCE_REGULARIZE", "LWP_F_REGULARIZE", "PL_F_REGULARIZE"].includes(item.type)) {
        const settings = await tx.companySettings.findUnique({ where: { id: "default" } });
        const [lateHour, lateMinute] = (settings?.lateAfter || "09:45").split(":").map(Number);
        const [endHour, endMinute] = (settings?.standardEnd || "18:00").split(":").map(Number);
        for (let index = 0; index < item.days; index++) {
          const workDate = new Date(Date.UTC(item.startDate.getUTCFullYear(), item.startDate.getUTCMonth(), item.startDate.getUTCDate() + index));
          if (item.type === "ATTENDANCE_REGULARIZE") {
            const checkIn = item.requestedCheckInAt!; const checkOut = item.requestedCheckOutAt!;
            const late = indiaMinutes(checkIn) > lateHour * 60 + lateMinute;
            const early = indiaMinutes(checkOut) < endHour * 60 + endMinute;
            await tx.attendance.upsert({
              where: { userId_workDate: { userId: item.userId, workDate } },
              create: { userId: item.userId, workDate, checkIn, checkOut, status: late ? "HALF_DAY" : "PRESENT", isLate: late, earlyCheckout: early },
              update: { checkIn, checkOut, status: late ? "HALF_DAY" : "PRESENT", isLate: late, earlyCheckout: early },
            });
          } else {
            const statusValue = item.type === "TOUR_OD" ? "ON_DUTY" : item.type === "LWP_F_REGULARIZE" ? "LWP_F" : "PL_F";
            await tx.attendance.upsert({
              where: { userId_workDate: { userId: item.userId, workDate } },
              create: { userId: item.userId, workDate, status: statusValue },
              update: { status: statusValue },
            });
          }
        }
      }
      return changed;
    });
    await writeAudit(actor.id, `HR_SERVICE_REQUEST_${status}`, "EmployeeServiceRequest", id, { employeeId: item.user.employeeId, type: item.type, remark: reviewerRemark });
    return NextResponse.json({ ok: true, request: updated });
  } catch (error) {
    console.error("hr-portal-request-review", error);
    return NextResponse.json({ error: "Unable to review this request." }, { status: 500 });
  }
}
