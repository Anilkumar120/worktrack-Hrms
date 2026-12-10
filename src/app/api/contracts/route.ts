import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";
import { sendEmailNotice } from "@/lib/notifications";

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const contracts = await prisma.employeeContract.findMany({ where: actor.role === "HR" ? { user: { is: { role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } } } } : actor.role === "ADMIN" || actor.role === "SUPER_ADMIN" ? {} : { userId: actor.id }, include: { user: { select: { name: true, employeeId: true, email: true } } }, orderBy: { assignedAt: "desc" }, take: 100 });
  return NextResponse.json({ contracts });
}
export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only HR/Admin can assign employee contracts." }, { status: 403 });
  try {
    const body = await request.json();
    const userId = String(body.userId ?? "");
    const title = String(body.title ?? "").trim();
    const text = String(body.body ?? "").trim();
    const employee = await prisma.user.findUnique({ where: { id: userId } });
    if (!employee || !title || !text || title.length > 160 || text.length > 20000) return NextResponse.json({ error: "Select an employee and enter a contract title and text (up to 20,000 characters)." }, { status: 400 });
    if (actor.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(employee.role)) return NextResponse.json({ error: "HR can assign contracts to Employee, Executive and Manager roles only." }, { status: 403 });
    const contract = await prisma.employeeContract.create({ data: { userId, title, body: text, effectiveFrom: body.effectiveFrom ? new Date(`${body.effectiveFrom}T00:00:00.000Z`) : null, assignedById: actor.id } });
    await writeAudit(actor.id, "EMPLOYEE_CONTRACT_ASSIGNED", "EmployeeContract", contract.id, { userId, title });
    if (employee.email) {
      try { await sendEmailNotice(employee.email, `New company document: ${title}`, `Hello ${employee.name},\n\nHR has assigned a company contract/policy to your WorkTrack account. Please log in to view and acknowledge it.\n\nEmployee ID: ${employee.employeeId}`); }
      catch (error) { console.error("contract-email-notice", error); }
    }
    return NextResponse.json({ ok: true, contract }, { status: 201 });
  } catch (error) {
    console.error("contract-create", error);
    return NextResponse.json({ error: "Unable to assign contract." }, { status: 500 });
  }
}
