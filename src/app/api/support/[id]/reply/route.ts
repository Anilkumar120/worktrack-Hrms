import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit";
import { sendEmailNotice } from "@/lib/notifications";
import { sendPushToUser } from "@/lib/push";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { id } = await context.params;
    const body = await request.json();
    const message = String(body.message ?? "").trim();
    if (message.length < 2) return NextResponse.json({ error: "Write a message first." }, { status: 400 });
    const ticket = await prisma.supportTicket.findUnique({ where: { id } });
    if (!ticket) return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
    const isAdmin = user.role === "SUPER_ADMIN" || user.role === "ADMIN";
    const isHr = user.role === "HR" || isAdmin;
    if (ticket.userId !== user.id) {
      if (!isHr) return NextResponse.json({ error: "You cannot access this ticket." }, { status: 403 });
      const owner = await prisma.user.findUnique({ where: { id: ticket.userId }, select: { role: true } });
      if (!owner || (user.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(owner.role))) return NextResponse.json({ error: "You cannot access this ticket." }, { status: 403 });
    }
    await prisma.$transaction([
      prisma.ticketMessage.create({ data: { ticketId: id, userId: user.id, message } }),
      prisma.supportTicket.update({ where: { id }, data: { status: isHr ? "IN_PROGRESS" : ticket.status === "RESOLVED" ? "OPEN" : ticket.status } }),
    ]);
    await writeAudit(user.id, "HR_TICKET_MESSAGE", "SupportTicket", id);
    if (isHr) await sendPushToUser(ticket.userId, "New HR inbox reply", `HR replied to: ${ticket.subject}`, { screen: "inbox", ticketId: id });
    try {
      if (isHr) {
        const employee = await prisma.user.findUnique({ where: { id: ticket.userId }, select: { email: true, name: true, employeeId: true } });
        if (employee?.email) await sendEmailNotice(employee.email, `[WorkTrack] HR replied: ${ticket.subject}`, `Hello ${employee.name},\n\n${message}\n\nSign in to WorkTrack to view the full conversation.`);
      } else {
        await sendEmailNotice(process.env.HR_EMAIL_ADDRESS, `[WorkTrack] Employee replied: ${ticket.subject}`, `From: ${user.name} (${user.employeeId})\n\n${message}`);
      }
    } catch (emailError) { console.error("Ticket email notification failed", emailError); }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("support-reply", error);
    return NextResponse.json({ error: "Unable to send message." }, { status: 500 });
  }
}
