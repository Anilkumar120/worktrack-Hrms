import type { User } from "@prisma/client";

export type UserRole = "SUPER_ADMIN" | "ADMIN" | "HR" | "MANAGER" | "EXECUTIVE" | "EMPLOYEE";
export const ADMIN_ROLES: readonly string[] = ["SUPER_ADMIN", "ADMIN"];
export const HR_ROLES: readonly string[] = ["SUPER_ADMIN", "ADMIN", "HR"];
export const APPROVER_ROLES: readonly string[] = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"];
export const EMPLOYEE_MANAGEMENT_ROLES: readonly string[] = ["SUPER_ADMIN", "ADMIN", "HR"];
export const isAdmin = (role: string) => ADMIN_ROLES.includes(role);
export const canManageEmployees = (role: string) => EMPLOYEE_MANAGEMENT_ROLES.includes(role);
export const canApprove = (role: string) => APPROVER_ROLES.includes(role);

export async function canReviewEmployee(actor: User, employeeId: string) {
  if (isAdmin(actor.role)) return true;
  if (actor.role === "HR") {
    const employee = await (await import("@/lib/prisma")).prisma.user.findUnique({ where: { id: employeeId }, select: { role: true } });
    return Boolean(employee && ["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(employee.role));
  }
  if (actor.role !== "MANAGER") return false;
  const employee = await (await import("@/lib/prisma")).prisma.user.findUnique({ where: { id: employeeId }, select: { managerId: true } });
  return employee?.managerId === actor.id;
}
