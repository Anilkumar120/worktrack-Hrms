import { prisma } from "@/lib/prisma";

export function addCalendarMonths(date: Date, months: number) {
  const result = new Date(date);
  const originalDay = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(originalDay, lastDay));
  return result;
}

export function completedServiceMonths(joiningDate: Date | null | undefined, onDate = new Date()) {
  if (!joiningDate) return 0;
  let months = (onDate.getUTCFullYear() - joiningDate.getUTCFullYear()) * 12 + onDate.getUTCMonth() - joiningDate.getUTCMonth();
  if (addCalendarMonths(joiningDate, months) > onDate) months -= 1;
  return Math.max(0, months);
}

export async function getOrCreateLeavePolicy(year: number) {
  const existing = await prisma.leaveYearPolicy.findUnique({ where: { year } });
  if (existing) return existing;
  const prior = await prisma.leaveYearPolicy.findUnique({ where: { year: year - 1 } });
  const settings = prior ? null : await prisma.companySettings.findUnique({ where: { id: "default" } });
  const source = prior ?? settings;
  return prisma.leaveYearPolicy.upsert({
    where: { year },
    create: {
      year,
      rhAnnualQuota: source?.rhAnnualQuota ?? 2,
      rhEligibilityMonths: source?.rhEligibilityMonths ?? 6,
      plMonthlyAccrual: source?.plMonthlyAccrual ?? 1.75,
      plAccrualDay: source?.plAccrualDay ?? 22,
      plAccrualTime: source?.plAccrualTime ?? "10:00",
      flAnnualQuota: source?.flAnnualQuota ?? 0,
      flLabel: source?.flLabel ?? "Festival / Floating Leave",
      flDescription: source?.flDescription ?? "Annual festival or floating leave entitlement set by HR.",
      compOffEnabled: source?.compOffEnabled ?? true,
      minNoticeDays: source?.minNoticeDays ?? 45,
      allowPlNoticeOffset: source?.allowPlNoticeOffset ?? false,
    },
    update: {},
  });
}

export function dateOnly(value: Date) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}
