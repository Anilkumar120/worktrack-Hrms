import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { distanceMeters, validCoordinates } from "@/lib/geo";
import { indiaDateKey, dateFromIndiaKey, indiaMinutes } from "@/lib/dates";
import { writeAudit } from "@/lib/audit";
import { canApprove, canReviewEmployee } from "@/lib/permissions";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  try {
    const body = await request.json();
    const action = String(body.action ?? "");
    const lat = body.lat;
    const lng = body.lng;
    if (!validCoordinates(lat, lng)) return NextResponse.json({ error: "Please allow location access and try again." }, { status: 400 });

    const settings = await prisma.companySettings.findUnique({ where: { id: "default" } });
    if (!settings || settings.officeLat === null || settings.officeLng === null) {
      return NextResponse.json({ error: "Company office location is not configured. Please contact Admin/HR." }, { status: 400 });
    }
    const distance = distanceMeters(lat, lng, settings.officeLat, settings.officeLng);
    if (distance > settings.radiusMeters) {
      return NextResponse.json({ error: `You are ${Math.round(distance)} m from the office. Attendance is allowed only within ${settings.radiusMeters} m.` }, { status: 403 });
    }

    const now = new Date();
    const workDate = dateFromIndiaKey(indiaDateKey(now));
    const existing = await prisma.attendance.findUnique({ where: { userId_workDate: { userId: user.id, workDate } } });

    if (action === "check-in") {
      if (existing?.checkIn) return NextResponse.json({ error: "Today's check-in is already recorded." }, { status: 409 });
      const [lateHour, lateMinute] = settings.lateAfter.split(":").map(Number);
      const late = indiaMinutes(now) > lateHour * 60 + lateMinute;
      const attendance = existing
        ? await prisma.attendance.update({ where: { id: existing.id }, data: {
            checkIn: now, checkInLat: lat, checkInLng: lng,
            isLate: late, status: late ? "HALF_DAY" : "PRESENT",
          } })
        : await prisma.attendance.create({ data: {
            userId: user.id, workDate, checkIn: now, checkInLat: lat, checkInLng: lng,
            isLate: late, status: late ? "HALF_DAY" : "PRESENT",
          } });
      await writeAudit(user.id, "ATTENDANCE_CHECK_IN", "Attendance", attendance.id, { distanceMeters: Math.round(distance), late });
      return NextResponse.json({ ok: true, attendance, distanceMeters: Math.round(distance) });
    }

    if (action === "check-out") {
      if (!existing?.checkIn) return NextResponse.json({ error: "Please check in before checking out." }, { status: 400 });
      const [endHour, endMinute] = settings.standardEnd.split(":").map(Number);
      const early = indiaMinutes(now) < endHour * 60 + endMinute;
      if (existing.checkOut && !existing.earlyCheckout) {
        return NextResponse.json({ error: "Today's check-out is already final. Contact HR/Admin for a correction." }, { status: 409 });
      }
      if (existing.checkOut && !early) {
        return NextResponse.json({ error: "The configured end time has passed. Ask HR/Admin/Manager to update this check-out." }, { status: 409 });
      }
      const previousCheckOut = existing.checkOut;
      const attendance = await prisma.attendance.update({ where: { id: existing.id }, data: {
        checkOut: now, checkOutLat: lat, checkOutLng: lng, earlyCheckout: early,
      } });
      await writeAudit(user.id, previousCheckOut ? "ATTENDANCE_CHECK_OUT_UPDATED" : "ATTENDANCE_CHECK_OUT", "Attendance", attendance.id, {
        distanceMeters: Math.round(distance), early,
        ...(previousCheckOut ? { previousCheckOut: previousCheckOut.toISOString(), updatedCheckOut: now.toISOString() } : {}),
      });
      return NextResponse.json({ ok: true, attendance, distanceMeters: Math.round(distance) });
    }

    return NextResponse.json({ error: "Invalid attendance action." }, { status: 400 });
  } catch (error) {
    console.error("attendance", error);
    return NextResponse.json({ error: "Could not save attendance. Refresh and check today's status." }, { status: 500 });
  }
}
export async function PATCH(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Please log in first." }, { status: 401 });
  if (!canApprove(actor.role)) {
    return NextResponse.json({ error: "Only Admin, HR or the assigned Manager can update another employee's attendance." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const action = String(body.action ?? "");
    const attendanceId = String(body.attendanceId ?? "");
    const remark = String(body.remark ?? "").trim();
    if (!attendanceId) return NextResponse.json({ error: "Attendance record is required." }, { status: 400 });
    if (remark.length < 5 || remark.length > 500) {
      return NextResponse.json({ error: "Enter a reason between 5 and 500 characters." }, { status: 400 });
    }

    const attendance = await prisma.attendance.findUnique({ where: { id: attendanceId } });
    if (!attendance) return NextResponse.json({ error: "Attendance record not found." }, { status: 404 });
    if (attendance.userId === actor.id) {
      return NextResponse.json({ error: "You cannot approve or edit your own attendance." }, { status: 403 });
    }
    if (!(await canReviewEmployee(actor, attendance.userId))) {
      return NextResponse.json({ error: "This employee is not assigned to you or is outside your HR permissions." }, { status: 403 });
    }

    if (action === "approve-full-day") {
      if (attendance.status !== "HALF_DAY") {
        return NextResponse.json({ error: "Only a half-day attendance record can be approved as a full day." }, { status: 409 });
      }
      const updated = await prisma.attendance.update({ where: { id: attendance.id }, data: { status: "PRESENT" } });
      await writeAudit(actor.id, "ATTENDANCE_FULL_DAY_APPROVED", "Attendance", attendance.id, {
        employeeUserId: attendance.userId, previousStatus: "HALF_DAY", newStatus: "PRESENT", remark,
      });
      return NextResponse.json({ ok: true, attendance: updated });
    }

    if (action === "update-checkout") {
      if (!attendance.checkIn || !attendance.checkOut) {
        return NextResponse.json({ error: "A recorded check-in and check-out are required before the checkout time can be updated." }, { status: 400 });
      }
      const checkoutTime = String(body.checkoutTime ?? "").trim();
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(checkoutTime)) {
        return NextResponse.json({ error: "Enter the new checkout time in 24-hour HH:MM format." }, { status: 400 });
      }
      const workDateKey = indiaDateKey(attendance.workDate);
      const requestedCheckOut = new Date(`${workDateKey}T${checkoutTime}:00+05:30`);
      if (Number.isNaN(requestedCheckOut.getTime()) || indiaDateKey(requestedCheckOut) !== workDateKey) {
        return NextResponse.json({ error: "The checkout time is invalid for this attendance date." }, { status: 400 });
      }
      if (requestedCheckOut > new Date()) {
        return NextResponse.json({ error: "Checkout time cannot be in the future." }, { status: 400 });
      }
      if (requestedCheckOut < attendance.checkIn) {
        return NextResponse.json({ error: "Checkout time cannot be earlier than the employee's check-in." }, { status: 400 });
      }
      const settings = await prisma.companySettings.findUnique({ where: { id: "default" } });
      const [endHour, endMinute] = (settings?.standardEnd ?? "18:00").split(":").map(Number);
      const early = indiaMinutes(requestedCheckOut) < endHour * 60 + endMinute;
      const updated = await prisma.attendance.update({
        where: { id: attendance.id }, data: { checkOut: requestedCheckOut, earlyCheckout: early },
      });
      await writeAudit(actor.id, "ATTENDANCE_CHECK_OUT_ADMIN_UPDATED", "Attendance", attendance.id, {
        employeeUserId: attendance.userId,
        previousCheckOut: attendance.checkOut.toISOString(),
        updatedCheckOut: requestedCheckOut.toISOString(),
        remark,
      });
      return NextResponse.json({ ok: true, attendance: updated });
    }

    return NextResponse.json({ error: "Invalid attendance update action." }, { status: 400 });
  } catch (error) {
    console.error("attendance-admin-update", error);
    return NextResponse.json({ error: "Could not update attendance. Refresh and try again." }, { status: 500 });
  }
}