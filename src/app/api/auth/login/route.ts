import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE, SESSION_DAYS } from "@/lib/auth";
import { randomToken, sha256, verifyPassword } from "@/lib/security";
import { writeAudit } from "@/lib/audit";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const employeeId = String(body.employeeId ?? "").trim().toUpperCase();
    const password = String(body.password ?? "");
    if (!/^[A-Z0-9_-]{2,32}$/.test(employeeId) || password.length < 1 || password.length > 128) {
      return NextResponse.json({ error: "Enter your Employee ID and password." }, { status: 400 });
    }

    const now = new Date();
    const attempt = await prisma.loginAttempt.findUnique({ where: { employeeId } });
    if (attempt?.lockedUntil && attempt.lockedUntil > now) {
      return NextResponse.json({ error: "Too many unsuccessful attempts. Please try again after 15 minutes." }, { status: 429 });
    }

    const user = await prisma.user.findUnique({ where: { employeeId } });
    const passwordOk = Boolean(user?.passwordHash) && await verifyPassword(password, user?.passwordHash);
    if (!user || !user.isActive || !passwordOk) {
      const windowExpired = !attempt || now.getTime() - attempt.windowStartedAt.getTime() > 15 * 60 * 1000;
      const nextAttempts = windowExpired ? 1 : (attempt?.attempts ?? 0) + 1;
      const lockedUntil = nextAttempts >= 10 ? new Date(now.getTime() + 15 * 60 * 1000) : null;
      await prisma.loginAttempt.upsert({
        where: { employeeId },
        create: { employeeId, attempts: nextAttempts, windowStartedAt: now, lockedUntil },
        update: {
          attempts: nextAttempts,
          windowStartedAt: windowExpired ? now : attempt!.windowStartedAt,
          lockedUntil,
        },
      });
      return NextResponse.json(
        { error: "Invalid Employee ID or password. If your password has not been set, contact HR/Admin." },
        { status: 401 },
      );
    }

    await prisma.loginAttempt.deleteMany({ where: { employeeId } });
    const token = randomToken();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
    await prisma.session.create({ data: { tokenHash: sha256(token), userId: user.id, expiresAt } });
    await writeAudit(user.id, "LOGIN", "User", user.id);

    const isMobileClient = request.headers.get("x-worktrack-client") === "mobile";
    const response = NextResponse.json({
      ok: true,
      user: { id: user.id, employeeId: user.employeeId, name: user.name, role: user.role },
      ...(isMobileClient ? { accessToken: token, expiresAt: expiresAt.toISOString() } : {}),
    });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });
    return response;
  } catch (error) {
    console.error("password-login", error);
    return NextResponse.json({ error: "Unable to sign in. Please try again." }, { status: 500 });
  }
}