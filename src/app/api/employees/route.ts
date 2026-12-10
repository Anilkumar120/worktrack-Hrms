import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { encryptSensitive, hashPassword } from "@/lib/security";
import { writeAudit } from "@/lib/audit";
import { completedServiceMonths, getOrCreateLeavePolicy } from "@/lib/leave-policy";

const allowedRoles = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER", "EXECUTIVE", "EMPLOYEE"] as const;
export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const employees = await prisma.user.findMany({
    where: actor.role === "HR" ? { role: { in: ["EMPLOYEE", "EXECUTIVE", "MANAGER"] } } : {},
    select: { id: true, employeeId: true, name: true, mobile: true, email: true, role: true, department: true, designation: true, isActive: true, joiningDate: true, managerId: true, uan: true, esiNumber: true, address: true, currentAddress: true, permanentAddress: true, emergencyContact: true, employmentType: true, dateOfBirth: true, bloodGroup: true, previousCompany: true, educationDetails: true },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ employees });
}

export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only Admin/HR can add employees." }, { status: 403 });
  try {
    const body = await request.json();
    const employeeId = String(body.employeeId ?? "").trim().toUpperCase();
    const name = String(body.name ?? "").trim();
    const mobile = String(body.mobile ?? "").replace(/\s/g, "");
    const password = String(body.password ?? "");
    const role = String(body.role ?? "EMPLOYEE");
    if (!employeeId || !name || !/^\+?[0-9]{10,15}$/.test(mobile)) return NextResponse.json({ error: "Employee ID, name and a valid mobile number are required." }, { status: 400 });
    if (password.length < 10 || password.length > 128) return NextResponse.json({ error: "Set an initial password between 10 and 128 characters." }, { status: 400 });
    if (!allowedRoles.includes(role as typeof allowedRoles[number])) return NextResponse.json({ error: "Invalid employee role." }, { status: 400 });
    if (actor.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(role)) return NextResponse.json({ error: "HR can create Employee, Executive or Manager accounts only." }, { status: 403 });
    if (["ADMIN", "SUPER_ADMIN"].includes(role) && actor.role !== "SUPER_ADMIN") return NextResponse.json({ error: "Only Super Admin can create Admin or Super Admin accounts." }, { status: 403 });
    const employmentType = String(body.employmentType ?? "FRESHER");
    if (!["FRESHER", "EXPERIENCED"].includes(employmentType)) return NextResponse.json({ error: "Select Fresher or Experienced." }, { status: 400 });
    if (body.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(body.pan).trim().toUpperCase())) return NextResponse.json({ error: "Enter a valid PAN number." }, { status: 400 });
    if (body.aadhaar && !/^[0-9]{12}$/.test(String(body.aadhaar).replace(/\D/g, ""))) return NextResponse.json({ error: "Aadhaar number must contain 12 digits." }, { status: 400 });
    if (body.ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(body.ifscCode).trim().toUpperCase())) return NextResponse.json({ error: "Enter a valid IFSC code." }, { status: 400 });
    const managerId = body.managerId ? String(body.managerId) : null;
    if (managerId && !(await prisma.user.findFirst({ where: { id: managerId, role: { in: ["MANAGER", "ADMIN", "SUPER_ADMIN"] }, isActive: true } }))) {
      return NextResponse.json({ error: "Select an active manager." }, { status: 400 });
    }
    const policy = await getOrCreateLeavePolicy(new Date().getFullYear());
    const joiningDate = body.joiningDate ? new Date(`${body.joiningDate}T00:00:00.000Z`) : null;
    if (body.joiningDate && (!joiningDate || Number.isNaN(joiningDate.getTime()))) return NextResponse.json({ error: "Enter a valid joining date." }, { status: 400 });
    if (employmentType === "EXPERIENCED" && !body.previousCompany) return NextResponse.json({ error: "Previous company name is required for experienced employees." }, { status: 400 });
    const rhEligible = completedServiceMonths(joiningDate, new Date()) >= policy.rhEligibilityMonths;
    const user = await prisma.user.create({ data: {
      employeeId, name, mobile, passwordHash: await hashPassword(password), role: role as any,
      email: body.email ? String(body.email).trim() : null,
      department: body.department ? String(body.department).trim() : null,
      designation: body.designation ? String(body.designation).trim() : null,
      joiningDate,
      dateOfBirth: body.dateOfBirth ? new Date(`${body.dateOfBirth}T00:00:00.000Z`) : null,
      employmentType,
      bloodGroup: body.bloodGroup ? String(body.bloodGroup).trim() : null,
      educationDetails: body.educationDetails ? String(body.educationDetails).trim() : null,
      previousCompany: body.previousCompany ? String(body.previousCompany).trim() : null,
      previousSalary: body.previousSalary ? String(body.previousSalary).trim() : null,
      managerId,
      bankAccountEncrypted: encryptSensitive(body.bankAccountNumber),
      ifscCode: body.ifscCode ? String(body.ifscCode).trim().toUpperCase() : null,
      panEncrypted: encryptSensitive(body.pan),
      aadhaarEncrypted: encryptSensitive(body.aadhaar),
      uan: body.uan ? String(body.uan).trim() : null,
      esiNumber: body.esiNumber ? String(body.esiNumber).trim() : null,
      address: body.currentAddress ? String(body.currentAddress).trim() : null,
      currentAddress: body.currentAddress ? String(body.currentAddress).trim() : null,
      permanentAddress: body.permanentAddress ? String(body.permanentAddress).trim() : null,
      emergencyContact: body.emergencyContact ? String(body.emergencyContact).trim() : null,
      leaveBalance: { create: { year: new Date().getFullYear(), rhTotal: rhEligible ? policy.rhAnnualQuota : 0, plTotal: 0, flTotal: policy.flAnnualQuota, compOffTotal: 0, rhGranted: rhEligible } },
    } });
    await writeAudit(actor.id, "EMPLOYEE_CREATED", "User", user.id, { employeeId, role });
    return NextResponse.json({ ok: true, employee: { id: user.id, employeeId: user.employeeId, name: user.name } }, { status: 201 });
  } catch (error: any) {
    if (error?.code === "P2002") return NextResponse.json({ error: "Employee ID or mobile number already exists." }, { status: 409 });
    console.error("employees-create", error);
    return NextResponse.json({ error: "Unable to create employee." }, { status: 500 });
  }
}
