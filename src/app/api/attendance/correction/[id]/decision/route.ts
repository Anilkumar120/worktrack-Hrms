import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canApprove, canReviewEmployee } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";
import { indiaMinutes } from "@/lib/dates";
import { sendPushToUser } from "@/lib/push";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canApprove(actor.role)) return NextResponse.json({ error: "You cannot review attendance corrections." }, { status: 403 });
  try {
    const { id } = await context.params;
    const body = await request.json();
    const decision = String(body.decision ?? "");
    const remark = String(body.remark ?? "").trim();
    if (!["APPROVED", "REJECTED"].includes(decision)) return NextResponse.json({ error: "Invalid decision." }, { status: 400 });
    if (!remark) return NextResponse.json({ error: "A review remark is required." }, { status: 400 });
    const correction = await prisma.attendanceCorrection.findUnique({ where: { id }, include: { attendance: true } });
    if (!correction) return NextResponse.json({ error: "Request not found." }, { status: 404 });
    if (!(await canReviewEmployee(actor, correction.userId))) return NextResponse.json({ error: "This employee is not assigned to you." }, { status: 403 });
    if (correction.status !== "PENDING") return NextResponse.json({ error: "This request has already been reviewed." }, { status: 409 });
    await prisma.$transaction(async (tx) => {
      await tx.attendanceCorrection.update({ where: { id }, data: { status: decision, reviewerId: actor.id, reviewerRemark: remark } });
      if (decision === "APPROVED") {
        const settings = await tx.companySettings.findUnique({ where: { id: "default" } });
        if (correction.requestedCheckOutAt) {
          const [endHour, endMinute] = (settings?.standardEnd ?? "18:00").split(":").map(Number);
          await tx.attendance.update({ where: { id: correction.attendanceId }, data: {
            checkOut: correction.requestedCheckOutAt,
            earlyCheckout: indiaMinutes(correction.requestedCheckOutAt) < endHour * 60 + endMinute,
          } });
        } else if (correction.requestedCheckInAt) {
          const [lateHour, lateMinute] = (settings?.lateAfter ?? "09:45").split(":").map(Number);
          const late = indiaMinutes(correction.requestedCheckInAt) > lateHour * 60 + lateMinute;
          await tx.attendance.update({ where: { id: correction.attendanceId }, data: {
            checkIn: correction.requestedCheckInAt,
            isLate: late,
            status: late ? "HALF_DAY" : "PRESENT",
          } });
        }
      }
    });
    await writeAudit(actor.id, `ATTENDANCE_CORRECTION_${decision}`, "AttendanceCorrection", id, { remark });
    await sendPushToUser(correction.userId, `Attendance correction ${decision.toLowerCase()}`, `Your attendance correction request was ${decision.toLowerCase()}.`, { screen: "attendance", requestId: id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("correction-decision", error);
    return NextResponse.json({ error: "Unable to review correction." }, { status: 500 });
  }
}
