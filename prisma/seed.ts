import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/security";
const prisma = new PrismaClient();

async function main() {
  const employeeId = process.env.SEED_ADMIN_EMPLOYEE_ID || "ADMIN001";
  const mobile = process.env.SEED_ADMIN_MOBILE || "9999999999";
  const name = process.env.SEED_ADMIN_NAME || "System Administrator";
  const initialPassword = process.env.SEED_ADMIN_PASSWORD || "";
  if (initialPassword.length < 12 || initialPassword.length > 128) {
    throw new Error("Set SEED_ADMIN_PASSWORD to a unique password between 12 and 128 characters before seeding the Super Admin.");
  }
  const existingAdmin = await prisma.user.findUnique({ where: { employeeId }, select: { passwordHash: true } });
  const passwordHash = existingAdmin?.passwordHash || await hashPassword(initialPassword);
  const admin = await prisma.user.upsert({
    where: { employeeId },
    update: { mobile, name, role: "SUPER_ADMIN", isActive: true, employmentStatus: "ACTIVE", retiredAt: null, ...(existingAdmin?.passwordHash ? {} : { passwordHash }) },
    create: { employeeId, mobile, name, passwordHash, role: "SUPER_ADMIN", isActive: true, designation: "System Administrator" },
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
  console.log("Sign in with Employee ID and the password configured in SEED_ADMIN_PASSWORD. Change it after first login.");
}
main().catch((error) => { console.error(error); process.exit(1); }).finally(async () => prisma.$disconnect());
