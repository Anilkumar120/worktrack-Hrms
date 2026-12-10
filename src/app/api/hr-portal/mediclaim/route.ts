import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { encryptSensitive, decryptSensitive, maskSensitive } from "@/lib/security";
import { writeAudit } from "@/lib/audit";

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const records = await prisma.mediclaimRecord.findMany({
    where: actor.role === "HR" ? { user: { is: { role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } } } } : actor.role === "ADMIN" || actor.role === "SUPER_ADMIN" ? {} : { userId: actor.id },
    include: { user: { select: { id: true, name: true, employeeId: true, department: true } } },
    orderBy: { validUntil: "desc" }, take: 300,
  });
  return NextResponse.json({ records: records.map(({ policyNumberEncrypted, ...record }) => ({ ...record, policyNumberMasked: maskSensitive(decryptSensitive(policyNumberEncrypted)) })) });
}

export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only HR/Admin can add or update Mediclaim records." }, { status: 403 });
  try {
    const body = await request.json();
    const userId = String(body.userId ?? "");
    const insurer = String(body.insurer ?? "").trim();
    const policyNumber = String(body.policyNumber ?? "").trim();
    const coverageAmount = body.coverageAmount === "" || body.coverageAmount == null ? null : Number(body.coverageAmount);
    const validFrom = body.validFrom ? new Date(body.validFrom) : null;
    const validUntil = body.validUntil ? new Date(body.validUntil) : null;
    if (!userId || insurer.length < 2 || (coverageAmount !== null && (!Number.isFinite(coverageAmount) || coverageAmount < 0)) || (validFrom && Number.isNaN(validFrom.getTime())) || (validUntil && Number.isNaN(validUntil.getTime())) || (validFrom && validUntil && validUntil < validFrom)) return NextResponse.json({ error: "Select an employee and enter valid insurer, coverage and policy dates." }, { status: 400 });
    const employee = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, employeeId: true, role: true } });
    if (!employee) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    if (actor.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(employee.role)) return NextResponse.json({ error: "HR can manage Mediclaim only for employee, executive and manager accounts." }, { status: 403 });
    const record = await prisma.mediclaimRecord.create({ data: {
      userId, insurer, policyNumberEncrypted: encryptSensitive(policyNumber), coverageAmount,
      validFrom,
      validUntil,
      dependents: String(body.dependents ?? "").trim() || null,
      remarks: String(body.remarks ?? "").trim() || null,
      createdById: actor.id,
    } });
    await writeAudit(actor.id, "MEDICLAIM_RECORD_CREATED", "MediclaimRecord", record.id, { employeeId: employee.employeeId, insurer });
    return NextResponse.json({ ok: true, record: { id: record.id, insurer, coverageAmount, validFrom: record.validFrom, validUntil: record.validUntil } }, { status: 201 });
  } catch (error) {
    console.error("mediclaim-create", error);
    return NextResponse.json({ error: "Unable to save Mediclaim details. Check ENCRYPTION_KEY." }, { status: 500 });
  }
}
