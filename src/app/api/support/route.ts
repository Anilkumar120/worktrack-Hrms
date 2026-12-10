import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit";
import { sendEmailNotice } from "@/lib/notifications";

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const subject = String(body.subject ?? "").trim();
    const message = String(body.message ?? "").trim();
    const category = String(body.category ?? "General").trim();
    if (subject.length < 3 || message.length < 5) return NextResponse.json({ error: "Enter a subject and describe the issue." }, { status: 400 });
    const ticket = await prisma.supportTicket.create({ data: { userId: user.id, subject, message, category } });
    await writeAudit(user.id, "HR_TICKET_CREATED", "SupportTicket", ticket.id);
    try { await sendEmailNotice(process.env.HR_EMAIL_ADDRESS, `[WorkTrack] ${subject}`, `From: ${user.name} (${user.employeeId})\nCategory: ${category}\n\n${message}`); }
    catch (emailError) { console.error("HR email notification failed", emailError); }
    return NextResponse.json({ ok: true, ticket }, { status: 201 });
  } catch (error) {
    console.error("support-ticket", error);
    return NextResponse.json({ error: "Unable to create support request." }, { status: 500 });
  }
}
