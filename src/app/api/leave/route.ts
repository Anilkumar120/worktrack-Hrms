import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { dayCountInclusive, indiaDateKey } from "@/lib/dates";
import { completedServiceMonths, getOrCreateLeavePolicy } from "@/lib/leave-policy";
import { writeAudit } from "@/lib/audit";
import { sendPushToUser } from "@/lib/push";

const TYPES = ["RH", "PL", "FL", "COMP_OFF"] as const;
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const type = String(body.type ?? "");
    const startDate = new Date(`${String(body.startDate ?? "")}T00:00:00.000Z`);
    const endDate = new Date(`${String(body.endDate ?? "")}T00:00:00.000Z`);
    const reason = String(body.reason ?? "").trim();
    if (!TYPES.includes(type as typeof TYPES[number]) || Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate < startDate || !reason || reason.length < 5) return NextResponse.json({ error: "Select a valid leave type and dates, and enter a reason." }, { status: 400 });
    if (startDate < new Date(`${indiaDateKey()}T00:00:00.000Z`)) return NextResponse.json({ error: "Leave cannot be applied for a past date. Contact HR for a correction." }, { status: 400 });
    if (startDate.getUTCFullYear() !== endDate.getUTCFullYear()) return NextResponse.json({ error: "A single leave request must be within one calendar year." }, { status: 400 });
    const days = dayCountInclusive(startDate, endDate);
    if (days > 30) return NextResponse.json({ error: "A single leave request cannot exceed 30 calendar days." }, { status: 400 });
    const currentYear = startDate.getUTCFullYear();
    const policy = await getOrCreateLeavePolicy(currentYear);
    if (type === "RH") {
      const serviceMonths = completedServiceMonths(user.joiningDate, new Date());
      if (serviceMonths < policy.rhEligibilityMonths) return NextResponse.json({ error: `RH leave becomes available after ${policy.rhEligibilityMonths} completed months of company service. Your completed company service is ${serviceMonths} month(s).` }, { status: 403 });
    }
    if (type === "COMP_OFF" && policy.compOffEnabled === false) return NextResponse.json({ error: "Compensatory Off is currently disabled by HR." }, { status: 403 });
    const balance = await prisma.leaveBalance.upsert({
      where: { userId: user.id },
      create: { userId: user.id, year: currentYear, rhTotal: policy.rhAnnualQuota, plTotal: 0, flTotal: policy.flAnnualQuota, compOffTotal: 0 },
      update: {},
    });
    const annualBalance = balance.year === currentYear ? balance : await prisma.leaveBalance.update({ where: { userId: user.id }, data: { year: currentYear, rhTotal: policy.rhAnnualQuota, flTotal: policy.flAnnualQuota } });
    const quota = type === "RH" ? annualBalance.rhTotal : type === "PL" ? annualBalance.plTotal : type === "FL" ? annualBalance.flTotal : annualBalance.compOffTotal;
    const reserved = await prisma.leaveRequest.aggregate({ where: { userId: user.id, type, status: { in: ["PENDING", "APPROVED"] }, ...(["PL", "COMP_OFF"].includes(type) ? {} : { startDate: { gte: new Date(`${currentYear}-01-01T00:00:00.000Z`), lt: new Date(`${currentYear + 1}-01-01T00:00:00.000Z`) } }) }, _sum: { days: true } });
    const reservedDays = reserved._sum.days ?? 0;
    if (reservedDays + days > quota) return NextResponse.json({ error: `Not enough ${type} balance. Available after pending requests: ${Math.max(0, quota - reservedDays)} day(s).` }, { status: 400 });
    const overlap = await prisma.leaveRequest.findFirst({ where: { userId: user.id, status: { in: ["PENDING", "APPROVED"] }, startDate: { lte: endDate }, endDate: { gte: startDate } } });
    if (overlap) return NextResponse.json({ error: "You already have a pending or approved leave overlapping these dates." }, { status: 409 });
    const leave = await prisma.leaveRequest.create({ data: { userId: user.id, type, startDate, endDate, days, reason } });
    await writeAudit(user.id, "LEAVE_REQUESTED", "LeaveRequest", leave.id, { type, days });
    if (user.managerId) await sendPushToUser(user.managerId, "Leave request received", `${user.name} submitted a ${type} leave request.`, { screen: "approvals", requestId: leave.id });
    return NextResponse.json({ ok: true, leave });
  } catch (error) {
    console.error("leave", error);
    return NextResponse.json({ error: "Unable to submit leave request." }, { status: 500 });
  }
}
