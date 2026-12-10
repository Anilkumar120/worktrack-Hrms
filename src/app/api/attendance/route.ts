import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { distanceMeters, validCoordinates } from "@/lib/geo";
import { indiaDateKey, dateFromIndiaKey, indiaMinutes } from "@/lib/dates";
import { writeAudit } from "@/lib/audit";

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
      if (existing.checkOut) return NextResponse.json({ error: "Today's check-out is already recorded. Submit a correction request if it was accidental." }, { status: 409 });
      const [endHour, endMinute] = settings.standardEnd.split(":").map(Number);
      const early = indiaMinutes(now) < endHour * 60 + endMinute;
      const attendance = await prisma.attendance.update({ where: { id: existing.id }, data: {
        checkOut: now, checkOutLat: lat, checkOutLng: lng, earlyCheckout: early,
      } });
      await writeAudit(user.id, "ATTENDANCE_CHECK_OUT", "Attendance", attendance.id, { distanceMeters: Math.round(distance), early });
      return NextResponse.json({ ok: true, attendance, distanceMeters: Math.round(distance) });
    }

    return NextResponse.json({ error: "Invalid attendance action." }, { status: 400 });
  } catch (error) {
    console.error("attendance", error);
    return NextResponse.json({ error: "Could not save attendance. Refresh and check today's status." }, { status: 500 });
  }
}
