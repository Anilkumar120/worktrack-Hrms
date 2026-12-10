import { NextResponse } from "next/server";
import { getCurrentUser, safeUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { indiaDateKey, dateFromIndiaKey } from "@/lib/dates";
import { APPROVER_ROLES, canManageEmployees, HR_ROLES } from "@/lib/permissions";
import { decryptSensitive, maskSensitive } from "@/lib/security";
import { completedServiceMonths, getOrCreateLeavePolicy } from "@/lib/leave-policy";
import { buildUpcomingMilestones } from "@/lib/milestones";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const today = dateFromIndiaKey(indiaDateKey());
  const monthStart = new Date(`${indiaDateKey().slice(0, 7)}-01T00:00:00.000Z`);
  const teamFilter = user.role === "MANAGER" ? { managerId: user.id } : {};
  const scopeIds = user.role === "MANAGER"
    ? (await prisma.user.findMany({ where: { managerId: user.id }, select: { id: true } })).map((item) => item.id)
    : [];
  const scopedWhere = user.role === "MANAGER" ? { userId: { in: scopeIds } } : {};
  const hrManagedRoles = ["EMPLOYEE", "EXECUTIVE", "MANAGER"];
  const todayAttendance = await prisma.attendance.findUnique({ where: { userId_workDate: { userId: user.id, workDate: today } } });
  const attendance = await prisma.attendance.findMany({
    where: { ...(user.role === "SUPER_ADMIN" || user.role === "ADMIN" ? {} : user.role === "HR" ? { user: { is: { role: { in: hrManagedRoles } } } } : user.role === "MANAGER" ? { userId: { in: [user.id, ...scopeIds] } } : { userId: user.id }), workDate: { gte: new Date(Date.now() - 35 * 86400000) } },
    include: { user: { select: { id: true, name: true, employeeId: true, department: true } } },
    orderBy: { workDate: "desc" }, take: 2000,
  });
  const myLeaves = await prisma.leaveRequest.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20 });
  const leaveRecords = canManageEmployees(user.role) || user.role === "MANAGER"
    ? await prisma.leaveRequest.findMany({
        where: user.role === "MANAGER" ? { userId: { in: [user.id, ...scopeIds] } } : user.role === "HR" ? { user: { is: { role: { in: hrManagedRoles } } } } : {},
        include: { user: { select: { id: true, name: true, employeeId: true, department: true } } },
        orderBy: { createdAt: "desc" }, take: 200,
      })
    : myLeaves;
  const myTickets = await prisma.supportTicket.findMany({ where: user.role === "HR" ? { user: { is: { role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } } } } : HR_ROLES.includes(user.role) ? {} : { userId: user.id }, include: { user: { select: { id: true, name: true, employeeId: true } }, messages: { include: { user: { select: { name: true, role: true } } }, orderBy: { createdAt: "asc" } } }, orderBy: { updatedAt: "desc" }, take: 20 });
  let pendingLeaves: any[] = [];
  let pendingCorrections: any[] = [];
  if (APPROVER_ROLES.includes(user.role)) {
    const approverFilter = user.role === "MANAGER" ? scopedWhere : user.role === "HR" ? { user: { is: { role: { in: hrManagedRoles } } } } : {};
    pendingLeaves = await prisma.leaveRequest.findMany({ where: { status: "PENDING", ...approverFilter }, include: { user: { select: { id: true, name: true, employeeId: true, department: true } } }, orderBy: { createdAt: "asc" } });
    pendingCorrections = await prisma.attendanceCorrection.findMany({ where: { status: "PENDING", ...approverFilter }, include: { user: { select: { id: true, name: true, employeeId: true } }, attendance: true }, orderBy: { createdAt: "asc" } });
  }
  const employees = canManageEmployees(user.role)
    ? await prisma.user.findMany({ where: { ...teamFilter, ...(user.role === "HR" ? { role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } } : {}) }, select: { id: true, employeeId: true, name: true, mobile: true, email: true, role: true, department: true, designation: true, isActive: true, employmentStatus: true, retiredAt: true, dateOfBirth: true, joiningDate: true, managerId: true, uan: true, esiNumber: true }, orderBy: { name: "asc" } })
    : [];
  const settings = await prisma.companySettings.findUnique({ where: { id: "default" } });
  const retirementAgeYears = settings?.retirementAgeYears ?? 58;
  // Milestone cards are company-wide and intentionally expose only name, role context and event date, never the stored date of birth.
  const milestoneEmployees = await prisma.user.findMany({
    where: { isActive: true, employmentStatus: "ACTIVE" },
    select: { id: true, employeeId: true, name: true, department: true, designation: true, dateOfBirth: true, joiningDate: true, employmentStatus: true, isActive: true },
    orderBy: { name: "asc" },
  });
  const milestones = buildUpcomingMilestones(milestoneEmployees, indiaDateKey(), retirementAgeYears, 30);

  // Overview dashboard metrics are scoped to the signed-in role; employee accounts never receive company totals.
  const statsScopeWhere = user.role === "SUPER_ADMIN" || user.role === "ADMIN"
    ? { isActive: true }
    : user.role === "HR"
      ? { isActive: true, role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } }
      : user.role === "MANAGER"
        ? { isActive: true, id: { in: [user.id, ...scopeIds] } }
        : { id: user.id };
  const scopedUsers = await prisma.user.findMany({ where: statsScopeWhere, select: { id: true, isActive: true } });
  const scopedUserIds = scopedUsers.map((item) => item.id);
  const [scopeTodayAttendance, scopePendingLeaveCount, scopePendingCorrectionCount] = await Promise.all([
    prisma.attendance.findMany({ where: { userId: { in: scopedUserIds }, workDate: today }, select: { status: true } }),
    prisma.leaveRequest.count({ where: { status: "PENDING", userId: { in: scopedUserIds } } }),
    prisma.attendanceCorrection.count({ where: { status: "PENDING", userId: { in: scopedUserIds } } }),
  ]);
  const roleStats = {
    scopeLabel: user.role === "MANAGER" ? "Assigned team" : user.role === "HR" ? "HR-managed employees" : user.role === "ADMIN" || user.role === "SUPER_ADMIN" ? "Company-wide" : "My account",
    activeEmployees: scopedUsers.length,
    presentToday: scopeTodayAttendance.filter((item) => ["PRESENT", "HALF_DAY", "ON_DUTY", "LWP_F", "PL_F"].includes(item.status)).length,
    absentToday: scopeTodayAttendance.filter((item) => item.status === "ABSENT").length,
    pendingReviews: scopePendingLeaveCount + scopePendingCorrectionCount,
  };
  const currentYearForPolicy = Number(indiaDateKey().slice(0, 4));
  const [leavePolicy, nextYearPolicy] = await Promise.all([getOrCreateLeavePolicy(currentYearForPolicy), getOrCreateLeavePolicy(currentYearForPolicy + 1)]);
  const activity = user.role === "SUPER_ADMIN" || user.role === "ADMIN"
    ? await prisma.auditLog.findMany({ include: { actor: { select: { name: true, employeeId: true } } }, orderBy: { createdAt: "desc" }, take: 80 })
    : [];
  const [monthAttendanceCount, monthAbsenceCount] = await Promise.all([
    prisma.attendance.count({ where: { userId: user.id, workDate: { gte: monthStart }, status: { in: ["PRESENT", "HALF_DAY", "ON_DUTY"] } } }),
    prisma.attendance.count({ where: { userId: user.id, workDate: { gte: monthStart }, status: "ABSENT" } }),
  ]);
  const currentYear = Number(indiaDateKey().slice(0, 4));
  const serviceMonths = completedServiceMonths(user.joiningDate, dateFromIndiaKey(indiaDateKey()));
  let leaveBalance = await prisma.leaveBalance.upsert({
    where: { userId: user.id },
    create: { userId: user.id, year: currentYear, rhTotal: serviceMonths >= leavePolicy.rhEligibilityMonths ? leavePolicy.rhAnnualQuota : 0, plTotal: 0, flTotal: leavePolicy.flAnnualQuota, compOffTotal: 0, rhGranted: serviceMonths >= leavePolicy.rhEligibilityMonths },
    update: {},
  });
  if (leaveBalance.year !== currentYear) leaveBalance = await prisma.leaveBalance.update({ where: { userId: user.id }, data: { year: currentYear, rhTotal: serviceMonths >= leavePolicy.rhEligibilityMonths ? leavePolicy.rhAnnualQuota : 0, flTotal: leavePolicy.flAnnualQuota, rhGranted: serviceMonths >= leavePolicy.rhEligibilityMonths } });
  else if (serviceMonths >= leavePolicy.rhEligibilityMonths && !leaveBalance.rhGranted) leaveBalance = await prisma.leaveBalance.update({ where: { userId: user.id }, data: { rhTotal: leavePolicy.rhAnnualQuota, rhGranted: true } });
  const yearStart = new Date(`${currentYear}-01-01T00:00:00.000Z`);
  const nextYearStart = new Date(`${currentYear + 1}-01-01T00:00:00.000Z`);
  const [yearReservedLeaves, monthApprovedLeaves, holidays, contracts, resignations, profileDocuments] = await Promise.all([
    prisma.leaveRequest.findMany({ where: { userId: user.id, status: { in: ["PENDING", "APPROVED"] }, startDate: { gte: yearStart, lt: nextYearStart } }, select: { type: true, days: true } }),
    prisma.leaveRequest.findMany({ where: { userId: user.id, status: "APPROVED", startDate: { gte: monthStart } }, select: { type: true, days: true } }),
    prisma.companyHoliday.findMany({ where: { date: { gte: dateFromIndiaKey(indiaDateKey()) } }, orderBy: { date: "asc" }, take: 80 }),
    prisma.employeeContract.findMany({ where: user.role === "HR" ? { user: { is: { role: { in: hrManagedRoles } } } } : HR_ROLES.includes(user.role) ? {} : { userId: user.id }, include: { user: { select: { name: true, employeeId: true } } }, orderBy: { assignedAt: "desc" }, take: 100 }),
    prisma.resignationRequest.findMany({ where: user.role === "HR" ? { user: { is: { role: { in: hrManagedRoles } } } } : HR_ROLES.includes(user.role) ? {} : { userId: user.id }, include: { user: { select: { name: true, employeeId: true, department: true } } }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.employeeDocument.findMany({ where: { userId: user.id }, select: { id: true, category: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
  ]);
  const availableAnnual = (type: string, total: number) => Math.max(0, total - yearReservedLeaves.filter((l) => l.type === type).reduce((sum, l) => sum + l.days, 0));
  const [allPlReservations, allCompOffReservations] = await Promise.all([
    prisma.leaveRequest.aggregate({ where: { userId: user.id, type: "PL", status: { in: ["PENDING", "APPROVED"] } }, _sum: { days: true } }),
    prisma.leaveRequest.aggregate({ where: { userId: user.id, type: "COMP_OFF", status: { in: ["PENDING", "APPROVED"] } }, _sum: { days: true } }),
  ]);
  const pendingNoticePl = resignations.filter((item) => item.status === "PENDING").reduce((sum, item) => sum + item.plOffsetDays, 0);
  const balance = {
    RH: availableAnnual("RH", serviceMonths >= leavePolicy.rhEligibilityMonths ? leaveBalance.rhTotal : 0),
    PL: Math.max(0, leaveBalance.plTotal - (allPlReservations._sum.days ?? 0) - pendingNoticePl),
    FL: availableAnnual("FL", leaveBalance.flTotal),
    COMP_OFF: Math.max(0, leaveBalance.compOffTotal - (allCompOffReservations._sum.days ?? 0)),
  };
  return NextResponse.json({
    user: safeUser(user),
    profile: { ...safeUser(user), panMasked: maskSensitive(decryptSensitive(user.panEncrypted)), aadhaarMasked: maskSensitive(decryptSensitive(user.aadhaarEncrypted)), bankAccountMasked: maskSensitive(decryptSensitive(user.bankAccountEncrypted)) },
    profileDocuments,
    todayAttendance, attendance, myLeaves, leaveRecords, myTickets,
    pendingLeaves, pendingCorrections, employees, settings, leavePolicy, nextYearPolicy, activity, holidays, contracts, resignations, milestones, roleStats, retirementAgeYears,
    stats: { monthAttendanceCount, monthAbsenceCount, pendingLeaveCount: myLeaves.filter((l) => l.status === "PENDING").length, monthLeaveDays: monthApprovedLeaves.reduce((sum, l) => sum + l.days, 0) },
    leaveEligibility: { completedServiceMonths: serviceMonths, rhEligible: serviceMonths >= leavePolicy.rhEligibilityMonths, plEligible: serviceMonths >= 1 },
    leaveBalance: balance,
  });
}
