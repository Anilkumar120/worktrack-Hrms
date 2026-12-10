import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees, isAdmin } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";
import { decryptSensitive, decryptSensitive as decrypt, encryptSensitive, encryptSensitive as encrypt } from "@/lib/security";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { id } = await context.params;
  const employee = await prisma.user.findUnique({ where: { id }, select: { id: true, employeeId: true, name: true, mobile: true, email: true, role: true, department: true, designation: true, isActive: true, employmentStatus: true, retiredAt: true, joiningDate: true, managerId: true, uan: true, esiNumber: true, address: true, currentAddress: true, permanentAddress: true, emergencyContact: true, dateOfBirth: true, employmentType: true, bloodGroup: true, educationDetails: true, previousCompany: true, previousSalary: true, bankAccountEncrypted: true, ifscCode: true, panEncrypted: true, aadhaarEncrypted: true, leaveBalance: true, documents: { select: { id: true, category: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true }, orderBy: { createdAt: "desc" } } } });
  if (!employee) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  if (employee.role === "SUPER_ADMIN" && actor.role !== "SUPER_ADMIN") return NextResponse.json({ error: "Only Super Admin can view this profile." }, { status: 403 });
  if (actor.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(employee.role)) return NextResponse.json({ error: "HR can view Employee, Executive and Manager profiles only." }, { status: 403 });
  await writeAudit(actor.id, "SENSITIVE_EMPLOYEE_PROFILE_VIEWED", "User", id);
  return NextResponse.json({ employee: {
    ...employee,
    pan: isAdmin(actor.role) ? decryptSensitive(employee.panEncrypted) : "Restricted",
    aadhaar: isAdmin(actor.role) ? decryptSensitive(employee.aadhaarEncrypted) : "Restricted",
    bankAccountNumber: isAdmin(actor.role) ? decrypt(employee.bankAccountEncrypted) : "Restricted",
    leaveBalance: employee.leaveBalance ? { rhTotal: employee.leaveBalance.rhTotal, plTotal: employee.leaveBalance.plTotal, flTotal: employee.leaveBalance.flTotal, compOffTotal: employee.leaveBalance.compOffTotal } : { rhTotal: 0, plTotal: 0, flTotal: 0, compOffTotal: 0 },
    panEncrypted: undefined, aadhaarEncrypted: undefined, bankAccountEncrypted: undefined,
  } });
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const { id } = await context.params;
    const body = await request.json();
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
    if (actor.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(existing.role)) return NextResponse.json({ error: "HR can manage Employee, Executive and Manager accounts only." }, { status: 403 });
    if (existing.role === "SUPER_ADMIN" && actor.role !== "SUPER_ADMIN") return NextResponse.json({ error: "Only Super Admin can modify the Super Admin account." }, { status: 403 });
    if (body.mobile !== undefined && !/^\+?[0-9]{10,15}$/.test(String(body.mobile).replace(/\s/g, ""))) return NextResponse.json({ error: "Enter a valid mobile number." }, { status: 400 });
    if (body.role !== undefined && !["SUPER_ADMIN", "ADMIN", "HR", "MANAGER", "EXECUTIVE", "EMPLOYEE"].includes(String(body.role))) return NextResponse.json({ error: "Select a valid employee role." }, { status: 400 });
    if (body.employmentType !== undefined && !["FRESHER", "EXPERIENCED"].includes(String(body.employmentType))) return NextResponse.json({ error: "Select Fresher or Experienced." }, { status: 400 });
    if (body.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(body.pan).trim().toUpperCase())) return NextResponse.json({ error: "Enter a valid PAN number." }, { status: 400 });
    if (body.aadhaar && !/^[0-9]{12}$/.test(String(body.aadhaar).replace(/\D/g, ""))) return NextResponse.json({ error: "Aadhaar number must contain 12 digits." }, { status: 400 });
    if (body.ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(body.ifscCode).trim().toUpperCase())) return NextResponse.json({ error: "Enter a valid IFSC code." }, { status: 400 });
    const data: any = {};
    const editable = ["name", "mobile", "email", "department", "designation", "uan", "esiNumber", "address", "currentAddress", "permanentAddress", "emergencyContact", "bloodGroup", "educationDetails", "previousCompany", "previousSalary", "ifscCode", "employmentType"];
    for (const field of editable) if (body[field] !== undefined) data[field] = body[field] === "" ? null : field === "mobile" ? String(body[field]).replace(/\s/g, "") : String(body[field]).trim();
    if (existing.employmentStatus === "RETIRED" && body.isActive === true) return NextResponse.json({ error: "A retired employee cannot be reactivated from the normal employee editor. Use an approved rehire workflow." }, { status: 409 });
    if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
    if (body.joiningDate !== undefined) data.joiningDate = body.joiningDate ? new Date(`${body.joiningDate}T00:00:00.000Z`) : null;
    if (body.dateOfBirth !== undefined) data.dateOfBirth = body.dateOfBirth ? new Date(`${body.dateOfBirth}T00:00:00.000Z`) : null;
    if (body.bankAccountNumber !== undefined) data.bankAccountEncrypted = encrypt(body.bankAccountNumber);
    if (body.pan !== undefined) data.panEncrypted = encryptSensitive(body.pan);
    if (body.aadhaar !== undefined) data.aadhaarEncrypted = encryptSensitive(body.aadhaar);
    if (body.managerId !== undefined) {
      if (body.managerId) {
        const manager = await prisma.user.findFirst({ where: { id: String(body.managerId), role: { in: ["MANAGER", "ADMIN", "SUPER_ADMIN"] }, isActive: true }, select: { id: true } });
        if (!manager || manager.id === id) return NextResponse.json({ error: "Select an active manager other than this employee." }, { status: 400 });
        data.managerId = manager.id;
      } else data.managerId = null;
    }
    if (body.role !== undefined) {
      if (!isAdmin(actor.role)) return NextResponse.json({ error: "Only Admin can change employee roles." }, { status: 403 });
      if ((existing.role === "SUPER_ADMIN" || body.role === "SUPER_ADMIN") && actor.role !== "SUPER_ADMIN") return NextResponse.json({ error: "Only Super Admin can edit or assign the Super Admin role." }, { status: 403 });
      data.role = body.role;
    }
    const updated = await prisma.user.update({ where: { id }, data });
    await writeAudit(actor.id, "EMPLOYEE_UPDATED", "User", id, { changedFields: [...Object.keys(data), ...["rhTotal", "plTotal", "flTotal"].filter((field) => body[field] !== undefined)] });
    return NextResponse.json({ ok: true, employee: { id: updated.id, employeeId: updated.employeeId, name: updated.name, isActive: updated.isActive } });
  } catch (error: any) {
    if (error?.code === "P2002") return NextResponse.json({ error: "Mobile number is already assigned." }, { status: 409 });
    console.error("employee-update", error);
    return NextResponse.json({ error: "Unable to update employee." }, { status: 500 });
  }
}
