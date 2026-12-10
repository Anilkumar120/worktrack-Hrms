import "dotenv/config";
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const employeeId = process.env.SEED_ADMIN_EMPLOYEE_ID || "ADMIN001";
  const mobile = process.env.SEED_ADMIN_MOBILE || "9999999999";
  const name = process.env.SEED_ADMIN_NAME || "System Administrator";
  const admin = await prisma.user.upsert({
    where: { employeeId },
    update: { mobile, name, role: "SUPER_ADMIN", isActive: true, employmentStatus: "ACTIVE", retiredAt: null },
    create: { employeeId, mobile, name, role: "SUPER_ADMIN", isActive: true, designation: "System Administrator" },
  });
  await prisma.leaveBalance.upsert({
    where: { userId: admin.id },
    update: {},
    create: { userId: admin.id, year: new Date().getFullYear(), rhTotal: 2, plTotal: 0, flTotal: 0 },
  });
  await prisma.companySettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default", companyName: "Your Company", officeName: "Head Office", radiusMeters: 100, lateAfter: "09:45", standardEnd: "18:00", timezone: "Asia/Kolkata", rhAnnualQuota: 2, rhEligibilityMonths: 6, plMonthlyAccrual: 1.75, plAccrualDay: 22, plAccrualTime: "10:00", flAnnualQuota: 0, flLabel: "Festival / Floating Leave", minNoticeDays: 45 },
  });
  console.log("Seed complete.");
  console.log(`Super Admin Employee ID: ${employeeId}`);
  console.log(`Registered mobile: ${mobile}`);
  console.log("Use Request OTP on the login page. In local development the OTP is shown on screen and in the terminal.");
}
main().catch((error) => { console.error(error); process.exit(1); }).finally(async () => prisma.$disconnect());
