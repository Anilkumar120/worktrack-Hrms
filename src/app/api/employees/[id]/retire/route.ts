import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees, isAdmin } from "@/lib/permissions";
import { indiaDateKey } from "@/lib/dates";
import { retirementDateFor } from "@/lib/milestones";
import { writeAudit } from "@/lib/audit";
import { sendEmailNotice } from "@/lib/notifications";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only Admin or HR can process retirement." }, { status: 403 });
  try {
    const { id } = await context.params;
    const body = await request.json();
    const remark = String(body.remark ?? "").trim();
    if (remark.length < 5) return NextResponse.json({ error: "A retirement decision remark of at least 5 characters is required." }, { status: 400 });
    const employee = await prisma.user.findUnique({ where: { id }, select: { id: true, employeeId: true, name: true, email: true, role: true, dateOfBirth: true, isActive: true, employmentStatus: true } });
    if (!employee) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    if (employee.role === "SUPER_ADMIN" || (employee.role === "ADMIN" && !isAdmin(actor.role)) || (actor.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(employee.role))) {
      return NextResponse.json({ error: "You do not have permission to process this employee's retirement." }, { status: 403 });
    }
    if (!employee.isActive || employee.employmentStatus === "RETIRED") return NextResponse.json({ error: "This employee is already inactive or retired." }, { status: 409 });
    if (!employee.dateOfBirth) return NextResponse.json({ error: "Date of birth is required before retirement eligibility can be verified." }, { status: 400 });
    const settings = await prisma.companySettings.findUnique({ where: { id: "default" }, select: { retirementAgeYears: true } });
    const retirementAge = settings?.retirementAgeYears ?? 58;
    const effectiveDate = retirementDateFor(employee.dateOfBirth, retirementAge);
    if (!effectiveDate || effectiveDate > indiaDateKey()) return NextResponse.json({ error: `Employee has not yet reached the configured retirement age of ${retirementAge}.` }, { status: 400 });

    await prisma.user.update({ where: { id }, data: { isActive: false, employmentStatus: "RETIRED", retiredAt: new Date() } });
    await writeAudit(actor.id, "EMPLOYEE_RETIRED", "User", id, { employeeId: employee.employeeId, retirementAge, eligibilityDate: effectiveDate, remark });
    if (employee.email) {
      try { await sendEmailNotice(employee.email, "Your employment status has been updated", `Dear ${employee.name},\n\nHR has recorded your retirement from the company's active employee directory. Please contact HR for your separation and full-and-final settlement details.\n\nRegards,\nHuman Resources`); }
      catch (error) { console.error("retirement-email", error); }
    }
    return NextResponse.json({ ok: true, employeeId: employee.employeeId, employmentStatus: "RETIRED", effectiveRetirementEligibilityDate: effectiveDate });
  } catch (error) {
    console.error("employee-retirement", error);
    return NextResponse.json({ error: "Unable to process retirement." }, { status: 500 });
  }
}
