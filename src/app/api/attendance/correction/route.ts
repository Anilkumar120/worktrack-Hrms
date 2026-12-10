import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { indiaDateKey, dateFromIndiaKey } from "@/lib/dates";
import { writeAudit } from "@/lib/audit";
import { sendPushToUser } from "@/lib/push";


export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const where = actor.role === "SUPER_ADMIN" || actor.role === "ADMIN"
    ? {}
    : actor.role === "HR"
      ? { user: { is: { role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } } } }
      : actor.role === "MANAGER"
        ? { OR: [{ userId: actor.id }, { user: { is: { managerId: actor.id } } }] }
        : { userId: actor.id };
  const corrections = await prisma.attendanceCorrection.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, employeeId: true } },
      attendance: { select: { workDate: true } },
      reviewer: { select: { name: true, employeeId: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  return NextResponse.json({ corrections });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const attendanceId = String(body.attendanceId ?? "");
    const checkoutRaw = String(body.requestedCheckOutAt ?? "");
    const checkinRaw = String(body.requestedCheckInAt ?? "");
    const requestedCheckout = checkoutRaw ? new Date(`${checkoutRaw}:00+05:30`) : null;
    const requestedCheckin = checkinRaw ? new Date(`${checkinRaw}:00+05:30`) : null;
    const reason = String(body.reason ?? "").trim();
    if (!attendanceId || Boolean(requestedCheckout) === Boolean(requestedCheckin) || (requestedCheckout && Number.isNaN(requestedCheckout.getTime())) || (requestedCheckin && Number.isNaN(requestedCheckin.getTime())) || !reason || reason.length < 5) {
      return NextResponse.json({ error: "Provide one corrected check-in OR check-out time and a reason (at least 5 characters)." }, { status: 400 });
    }
    const today = dateFromIndiaKey(indiaDateKey());
    const attendance = await prisma.attendance.findFirst({ where: { id: attendanceId, userId: user.id, workDate: today } });
    if (!attendance?.checkIn) return NextResponse.json({ error: "Today's attendance record was not found." }, { status: 404 });
    const requested = requestedCheckout || requestedCheckin!;
    if (requested > new Date()) return NextResponse.json({ error: "Corrected time cannot be in the future." }, { status: 400 });
    if (requestedCheckin && indiaDateKey(requestedCheckin) !== indiaDateKey(attendance.workDate)) return NextResponse.json({ error: "Corrected check-in time must be on the attendance date." }, { status: 400 });
    if (requestedCheckout && attendance.checkIn && requestedCheckout < attendance.checkIn) return NextResponse.json({ error: "Corrected check-out time cannot be earlier than check-in." }, { status: 400 });
    if (requestedCheckin && attendance.checkOut && requestedCheckin > attendance.checkOut) return NextResponse.json({ error: "Corrected check-in time cannot be after the recorded check-out." }, { status: 400 });
    const pending = await prisma.attendanceCorrection.findFirst({ where: { attendanceId, status: "PENDING" } });
    if (pending) return NextResponse.json({ error: "A correction request is already pending." }, { status: 409 });
    const correction = await prisma.attendanceCorrection.create({ data: {
      attendanceId, userId: user.id,
      requestedCheckOutAt: requestedCheckout,
      previousCheckOutAt: requestedCheckout ? attendance.checkOut : null,
      requestedCheckInAt: requestedCheckin,
      previousCheckInAt: requestedCheckin ? attendance.checkIn : null,
      reason,
    } });
    await writeAudit(user.id, "ATTENDANCE_CORRECTION_REQUESTED", "AttendanceCorrection", correction.id, { reason });
    if (user.managerId) await sendPushToUser(user.managerId, "Attendance correction requested", `${user.name} submitted an attendance correction.`, { screen: "approvals", requestId: correction.id });
    return NextResponse.json({ ok: true, correction });
  } catch (error) {
    console.error("attendance-correction", error);
    return NextResponse.json({ error: "Unable to submit correction request." }, { status: 500 });
  }
}
