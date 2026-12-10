import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth";
import { randomToken, sha256 } from "@/lib/security";
import { writeAudit } from "@/lib/audit";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const employeeId = String(body.employeeId ?? "").trim().toUpperCase();
    const mobile = String(body.mobile ?? "").replace(/\s/g, "");
    const otp = String(body.otp ?? "").trim();
    if (!employeeId || !mobile || !/^\d{6}$/.test(otp)) {
      return NextResponse.json({ error: "Enter the six-digit OTP." }, { status: 400 });
    }
    const record = await prisma.otpCode.findFirst({
      where: { employeeId, mobile, consumedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: 5 } },
      orderBy: { createdAt: "desc" },
    });
    if (!record || record.codeHash !== sha256(`${employeeId}:${mobile}:${otp}`)) {
      if (record) await prisma.otpCode.update({ where: { id: record.id }, data: { attempts: { increment: 1 } } });
      return NextResponse.json({ error: "OTP is incorrect or expired. Request a new OTP." }, { status: 400 });
    }
    const user = await prisma.user.findFirst({ where: { employeeId, mobile, isActive: true } });
    if (!user) return NextResponse.json({ error: "Employee account is inactive. Contact HR." }, { status: 403 });

    const token = randomToken();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
    await prisma.$transaction([
      prisma.otpCode.update({ where: { id: record.id }, data: { consumedAt: new Date() } }),
      prisma.session.create({ data: { tokenHash: sha256(token), userId: user.id, expiresAt } }),
    ]);
    await writeAudit(user.id, "LOGIN", "User", user.id);
    const isMobileClient = request.headers.get("x-worktrack-client") === "mobile";
    const response = NextResponse.json({
      ok: true,
      user: { id: user.id, employeeId: user.employeeId, name: user.name, role: user.role },
      ...(isMobileClient ? { accessToken: token, expiresAt: expiresAt.toISOString() } : {}),
    });
    response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", expires: expiresAt });
    return response;
  } catch (error) {
    console.error("verify-otp", error);
    return NextResponse.json({ error: "Unable to verify OTP." }, { status: 500 });
  }
}
