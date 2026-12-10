import { prisma } from "@/lib/prisma";

export async function sendPushToUser(userId: string, title: string, body: string, data?: Record<string, string>) {
  try {
    const devices = await prisma.pushDevice.findMany({ where: { userId }, select: { expoPushToken: true } });
    if (!devices.length) return;
    const messages = devices.map(({ expoPushToken }) => ({
      to: expoPushToken, sound: "default", title, body, data: data ?? {},
      priority: "high", channelId: "worktrack-updates",
    }));
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { Accept: "application/json", "Accept-encoding": "gzip, deflate", "Content-Type": "application/json" },
      body: JSON.stringify(messages),
    });
    if (!response.ok) console.error("WorkTrack push gateway returned", response.status, await response.text());
  } catch (error) {
    // Push delivery must never roll back a leave/attendance decision.
    console.error("WorkTrack push notification failed", error);
  }
}
