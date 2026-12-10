import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { hashPassword } from "@/lib/security";
import { writeAudit } from "@/lib/audit";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only Admin/HR can reset employee passwords." }, { status: 403 });

  try {
    const { id } = await context.params;
    const body = await request.json();
    const password = String(body.password ?? "");
    if (password.length < 10 || password.length > 128) {
      return NextResponse.json({ error: "Password must be between 10 and 128 characters." }, { status: 400 });
    }

    const employee = await prisma.user.findUnique({ where: { id }, select: { id: true, employeeId: true, role: true } });
    if (!employee) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    if (actor.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(employee.role)) {
      return NextResponse.json({ error: "HR can reset passwords for Employee, Executive and Manager accounts only." }, { status: 403 });
    }
    if (employee.role === "SUPER_ADMIN" && actor.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Only Super Admin can reset this account password." }, { status: 403 });
    }

    const passwordHash = await hashPassword(password);
    await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { passwordHash } }),
      prisma.session.deleteMany({ where: { userId: id } }),
    ]);
    await writeAudit(actor.id, "EMPLOYEE_PASSWORD_RESET", "User", id, { employeeId: employee.employeeId });
    return NextResponse.json({ ok: true, message: "Password reset successfully. The employee must sign in again." });
  } catch (error) {
    console.error("employee-password-reset", error);
    return NextResponse.json({ error: "Unable to reset employee password." }, { status: 500 });
  }
}