import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isAdmin } from "@/lib/permissions";
import { validCoordinates } from "@/lib/geo";
import { writeAudit } from "@/lib/audit";

export async function PATCH(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const hr = actor.role === "HR";
  if (!isAdmin(actor.role) && !hr) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = await request.json();
    const data: any = {};
    if (!hr) {
      if (body.companyName !== undefined) data.companyName = String(body.companyName).trim();
      if (body.officeName !== undefined) data.officeName = String(body.officeName).trim();
      if (body.officeLat !== undefined || body.officeLng !== undefined) {
        if (body.officeLat === null && body.officeLng === null) { data.officeLat = null; data.officeLng = null; }
        else if (validCoordinates(body.officeLat, body.officeLng)) { data.officeLat = body.officeLat; data.officeLng = body.officeLng; }
        else return NextResponse.json({ error: "Enter valid office latitude and longitude." }, { status: 400 });
      }
      if (body.radiusMeters !== undefined) {
        const radius = Number(body.radiusMeters);
        if (!Number.isInteger(radius) || radius < 20 || radius > 1000) return NextResponse.json({ error: "Radius must be between 20 and 1,000 metres." }, { status: 400 });
        data.radiusMeters = radius;
      }
      if (body.lateAfter !== undefined && /^([01]\d|2[0-3]):[0-5]\d$/.test(body.lateAfter)) data.lateAfter = body.lateAfter;
      if (body.standardEnd !== undefined && /^([01]\d|2[0-3]):[0-5]\d$/.test(body.standardEnd)) data.standardEnd = body.standardEnd;
    }
    if (body.retirementAgeYears !== undefined && !isAdmin(actor.role)) return NextResponse.json({ error: "Only Admin can change the retirement age policy." }, { status: 403 });
    const numericRules: Record<string, [number, number]> = { rhAnnualQuota: [0, 30], rhEligibilityMonths: [0, 24], plMonthlyAccrual: [0, 10], plAccrualDay: [1, 28], flAnnualQuota: [0, 60], minNoticeDays: [45, 180], retirementAgeYears: [50, 70] };
    for (const [field, [min, max]] of Object.entries(numericRules)) if (body[field] !== undefined) {
      const value = Number(body[field]);
      if (!Number.isFinite(value) || value < min || value > max) return NextResponse.json({ error: `${field} must be between ${min} and ${max}.` }, { status: 400 });
      data[field] = value;
    }
    if (body.plAccrualTime !== undefined) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(body.plAccrualTime)) return NextResponse.json({ error: "Enter a valid PL accrual time." }, { status: 400 });
      data.plAccrualTime = body.plAccrualTime;
    }
    if (body.flLabel !== undefined) data.flLabel = String(body.flLabel).trim().slice(0, 80);
    if (body.flDescription !== undefined) data.flDescription = String(body.flDescription).trim().slice(0, 1000);
    if (body.compOffEnabled !== undefined) data.compOffEnabled = Boolean(body.compOffEnabled);
    if (body.allowPlNoticeOffset !== undefined) data.allowPlNoticeOffset = Boolean(body.allowPlNoticeOffset);
    const settings = await prisma.companySettings.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data });
    await writeAudit(actor.id, "COMPANY_SETTINGS_UPDATED", "CompanySettings", "default", data);
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    console.error("settings", error);
    return NextResponse.json({ error: "Unable to save settings." }, { status: 500 });
  }
}
