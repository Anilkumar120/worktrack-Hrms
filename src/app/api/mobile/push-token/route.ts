import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const token = String(body.expoPushToken ?? "").trim();
    const platform = String(body.platform ?? "").trim().toUpperCase();
    const deviceName = body.deviceName ? String(body.deviceName).slice(0, 120) : null;
    if (!/^(Expo|Exponent)PushToken\[[^\]]+\]$/.test(token)) return NextResponse.json({ error: "Invalid Expo push token." }, { status: 400 });
    if (!["IOS", "ANDROID"].includes(platform)) return NextResponse.json({ error: "Unsupported device platform." }, { status: 400 });
    await prisma.pushDevice.upsert({
      where: { expoPushToken: token },
      create: { userId: user.id, expoPushToken: token, platform, deviceName },
      update: { userId: user.id, platform, deviceName },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("mobile-push-token", error);
    return NextResponse.json({ error: "Unable to register this device." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const token = String(body.expoPushToken ?? "").trim();
    await prisma.pushDevice.deleteMany({ where: { userId: user.id, expoPushToken: token } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Unable to remove this device." }, { status: 500 });
  }
}
