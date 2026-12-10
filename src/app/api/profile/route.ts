import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { encryptSensitive } from "@/lib/security";
import { writeAudit } from "@/lib/audit";

export async function PATCH(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const data: any = {};
    const fields = ["email", "bloodGroup", "educationDetails", "currentAddress", "permanentAddress", "emergencyContact", "ifscCode", "previousCompany", "previousSalary"];
    for (const field of fields) if (body[field] !== undefined) data[field] = body[field] === "" ? null : String(body[field]).trim();
    if (body.email && !/^\S+@\S+\.\S+$/.test(String(body.email))) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    if (body.ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(body.ifscCode).trim().toUpperCase())) return NextResponse.json({ error: "Enter a valid IFSC code." }, { status: 400 });
    if (body.dateOfBirth !== undefined) data.dateOfBirth = body.dateOfBirth ? new Date(`${body.dateOfBirth}T00:00:00.000Z`) : null;
    for (const field of ["pan", "aadhaar", "bankAccountNumber"] as const) if (body[field] !== undefined && String(body[field]).trim()) {
      const key = field === "pan" ? "panEncrypted" : field === "aadhaar" ? "aadhaarEncrypted" : "bankAccountEncrypted";
      data[key] = encryptSensitive(String(body[field]));
    }
    if (body.aadhaar && !/^\d{12}$/.test(String(body.aadhaar))) return NextResponse.json({ error: "Aadhaar must contain 12 digits." }, { status: 400 });
    if (body.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(body.pan).toUpperCase())) return NextResponse.json({ error: "Enter a valid PAN format." }, { status: 400 });
    const updated = await prisma.user.update({ where: { id: user.id }, data });
    await writeAudit(user.id, "EMPLOYEE_SELF_PROFILE_UPDATED", "User", user.id, { changedFields: Object.keys(data) });
    return NextResponse.json({ ok: true, profile: { email: updated.email, ifscCode: updated.ifscCode, currentAddress: updated.currentAddress, permanentAddress: updated.permanentAddress } });
  } catch (error) {
    console.error("profile-update", error);
    return NextResponse.json({ error: "Unable to update your profile." }, { status: 500 });
  }
}
