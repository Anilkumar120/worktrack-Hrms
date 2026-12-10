import { NextResponse } from "next/server";
import { getCurrentUser, safeUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const teamFilter = actor.role === "MANAGER" ? { managerId: actor.id } : {};
  const [employees, holidays, myRequests, resources, currentProfile] = await Promise.all([
    canManageEmployees(actor.role) || actor.role === "MANAGER"
      ? prisma.user.findMany({ where: { isActive: true, ...teamFilter, ...(actor.role === "HR" ? { role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } } : actor.role === "ADMIN" || actor.role === "SUPER_ADMIN" ? { role: { not: "SUPER_ADMIN" } } : {}) }, select: { id: true, employeeId: true, name: true, mobile: true, email: true, department: true, designation: true, role: true, joiningDate: true, manager: { select: { name: true, employeeId: true } } }, orderBy: { name: "asc" }, take: 500 })
      : Promise.resolve([]),
    prisma.companyHoliday.findMany({ orderBy: { date: "asc" }, take: 500 }),
    prisma.employeeServiceRequest.findMany({ where: { userId: actor.id }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.portalResource.findMany({ where: { ...((actor.role === "ADMIN" || actor.role === "SUPER_ADMIN") ? {} : { isActive: true }), type: { in: ["LIBRARY", "POLICY", "FORM", "EVENT", "HOLIDAY_CALENDAR", "PAYROLL_LINK", "MEDICLAIM_INFO"] } }, orderBy: [{ type: "asc" }, { startsAt: "asc" }, { createdAt: "desc" }], take: 300 }),
    prisma.user.findUnique({ where: { id: actor.id }, include: { manager: { select: { id: true, name: true, employeeId: true, designation: true } } } }),
  ]);
  const safeResources = resources.map(({ storedName, ...resource }) => ({ ...resource, downloadUrl: storedName ? `/api/hr-portal/resources/${resource.id}/download` : null }));
  return NextResponse.json({ user: safeUser(actor), currentManager: currentProfile?.manager || null, employees, holidays, myRequests, resources: safeResources });
}
