import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { getOrCreateLeavePolicy } from "@/lib/leave-policy";
import { writeAudit } from "@/lib/audit";

export async function GET(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const requestedYear = Number(request.nextUrl.searchParams.get("year") || new Date().getFullYear());
  if (!Number.isInteger(requestedYear) || requestedYear < 2020 || requestedYear > 2100) return NextResponse.json({ error: "Invalid policy year." }, { status: 400 });
  return NextResponse.json({ policy: await getOrCreateLeavePolicy(requestedYear) });
}
export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only HR/Admin can manage annual leave policies." }, { status: 403 });
  try {
    const body = await request.json();
    const year = Number(body.year);
    if (!Number.isInteger(year) || year < new Date().getFullYear() || year > new Date().getFullYear() + 3) return NextResponse.json({ error: "You can configure the current year or up to three upcoming years." }, { status: 400 });
    const limits: Record<string, [number, number]> = { rhAnnualQuota: [0, 30], rhEligibilityMonths: [0, 24], plMonthlyAccrual: [0, 10], plAccrualDay: [1, 28], flAnnualQuota: [0, 60], minNoticeDays: [45, 180] };
    const data: any = {};
    for (const [field, [min, max]] of Object.entries(limits)) {
      const value = Number(body[field]);
      if (!Number.isFinite(value) || value < min || value > max) return NextResponse.json({ error: `${field} must be between ${min} and ${max}.` }, { status: 400 });
      data[field] = value;
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.plAccrualTime))) return NextResponse.json({ error: "Enter a valid PL accrual time." }, { status: 400 });
    data.plAccrualTime = String(body.plAccrualTime);
    data.flLabel = String(body.flLabel ?? "Festival / Floating Leave").trim().slice(0, 80);
    data.flDescription = String(body.flDescription ?? "").trim().slice(0, 1000);
    data.compOffEnabled = Boolean(body.compOffEnabled);
    data.allowPlNoticeOffset = Boolean(body.allowPlNoticeOffset);
    const policy = await prisma.leaveYearPolicy.upsert({ where: { year }, create: { year, ...data }, update: data });
    await writeAudit(actor.id, "ANNUAL_LEAVE_POLICY_UPDATED", "LeaveYearPolicy", policy.id, { year, ...data });
    return NextResponse.json({ ok: true, policy });
  } catch (error) {
    console.error("leave-policy", error);
    return NextResponse.json({ error: "Unable to save annual leave policy." }, { status: 500 });
  }
}
