import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { sha256 } from "@/lib/security";

export const SESSION_COOKIE = "worktrack_session";
export const SESSION_DAYS = 30; // Keep an employee signed in on the same device for 30 days.

export async function getCurrentUser() {
  // Native clients use a long random bearer token stored in the device secure keystore.
  // Browser sessions continue to use the httpOnly cookie below.
  const requestHeaders = await headers();
  const authorization = requestHeaders.get("authorization") ?? "";
  const bearerToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const cookieStore = await cookies();
  const token = bearerToken || cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt <= new Date() || !session.user.isActive) return null;
  return session.user;
}

export function safeUser(user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>) {
  return {
    id: user.id,
    employeeId: user.employeeId,
    name: user.name,
    mobile: user.mobile,
    email: user.email,
    role: user.role,
    department: user.department,
    joiningDate: user.joiningDate,
    managerId: user.managerId,
    isActive: user.isActive,
    employmentStatus: user.employmentStatus,
    retiredAt: user.retiredAt,
    address: user.address,
    currentAddress: user.currentAddress,
    permanentAddress: user.permanentAddress,
    dateOfBirth: user.dateOfBirth,
    employmentType: user.employmentType,
    designation: user.designation,
    bloodGroup: user.bloodGroup,
    educationDetails: user.educationDetails,
    previousCompany: user.previousCompany,
    previousSalary: user.previousSalary,
    ifscCode: user.ifscCode,
    emergencyContact: user.emergencyContact,
    uan: user.uan,
    esiNumber: user.esiNumber,
  };
}
