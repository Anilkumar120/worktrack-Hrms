import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { randomOtp, sha256 } from "@/lib/security";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const employeeId = String(body.employeeId ?? "").trim().toUpperCase();
    const mobile = String(body.mobile ?? "").replace(/\s/g, "");
    if (!employeeId || !/^\+?[0-9]{10,15}$/.test(mobile)) {
      return NextResponse.json({ error: "Enter a valid Employee ID and registered mobile number." }, { status: 400 });
    }
    const user = await prisma.user.findFirst({ where: { employeeId, mobile, isActive: true } });
    // Do not reveal whether an employee ID or phone number exists.
    if (!user) return NextResponse.json({ ok: true, message: "When the details match an active employee, an OTP will be sent." });

    const since = new Date(Date.now() - 15 * 60 * 1000);
    const recentCount = await prisma.otpCode.count({ where: { employeeId, mobile, createdAt: { gte: since } } });
    if (recentCount >= 5) return NextResponse.json({ error: "Too many OTP requests. Please try again after 15 minutes." }, { status: 429 });

    const code = randomOtp();
    await prisma.otpCode.create({ data: {
      employeeId, mobile, codeHash: sha256(`${employeeId}:${mobile}:${code}`),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    } });

    if (process.env.NODE_ENV === "production") {
      const gateway = process.env.SMS_GATEWAY_URL;
      if (!gateway) return NextResponse.json({ error: "SMS gateway is not configured. Contact the system administrator." }, { status: 503 });
      const response = await fetch(gateway, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(process.env.SMS_GATEWAY_TOKEN ? { Authorization: `Bearer ${process.env.SMS_GATEWAY_TOKEN}` } : {}) },
        body: JSON.stringify({ to: mobile, message: `Your WorkTrack login OTP is ${code}. It expires in 5 minutes.` }),
      });
      if (!response.ok) return NextResponse.json({ error: "Unable to send OTP right now. Please contact HR." }, { status: 502 });
      return NextResponse.json({ ok: true, message: "OTP sent to your registered mobile number." });
    }

    console.info(`[WORKTRACK DEV OTP] ${employeeId} / ${mobile}: ${code}`);
    return NextResponse.json({ ok: true, message: "Development OTP generated. Use the code displayed here for local testing.", developmentOtp: code });
  } catch (error) {
    console.error("request-otp", error);
    return NextResponse.json({ error: "Unable to request OTP." }, { status: 500 });
  }
}
