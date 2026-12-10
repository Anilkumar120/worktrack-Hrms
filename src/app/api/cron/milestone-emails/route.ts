import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { indiaDateKey, dateFromIndiaKey } from "@/lib/dates";
import { eventDateForCurrentYear, daysBetween, retirementDateFor } from "@/lib/milestones";
import { sendEmailNotice } from "@/lib/notifications";
import { writeAudit } from "@/lib/audit";

function dateLabel(key: string) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "long", year: "numeric" }).format(new Date(`${key}T00:00:00.000Z`));
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const todayKey = indiaDateKey();
  const year = Number(todayKey.slice(0, 4));
  const settings = await prisma.companySettings.findUnique({ where: { id: "default" }, select: { retirementAgeYears: true } });
  const retirementAge = settings?.retirementAgeYears ?? 58;
  const employees = await prisma.user.findMany({
    where: { isActive: true, employmentStatus: "ACTIVE" },
    select: { id: true, name: true, employeeId: true, email: true, manager: { select: { email: true } }, dateOfBirth: true, joiningDate: true },
  });

  let created = 0;
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const employee of employees) {
    const events: Array<{ type: string; eventDate: string; subject: string; body: string; recipients: string[] }> = [];
    if (employee.dateOfBirth) {
      const birthday = eventDateForCurrentYear(employee.dateOfBirth, year);
      if (birthday === todayKey) {
        events.push({ type: "BIRTHDAY", eventDate: birthday, subject: `Happy Birthday, ${employee.name}!`, body: `Dear ${employee.name},\n\nWishing you a very happy birthday and a wonderful year ahead.\n\nBest wishes,\nHuman Resources`, recipients: employee.email ? [employee.email] : [] });
      }
      const retirementDate = retirementDateFor(employee.dateOfBirth, retirementAge);
      if (retirementDate) {
        const daysUntil = daysBetween(todayKey, retirementDate);
        const reminderType = daysUntil === 90 ? "RETIREMENT_90_DAYS" : daysUntil === 30 ? "RETIREMENT_30_DAYS" : daysUntil === 0 ? "RETIREMENT_TODAY" : daysUntil < 0 ? "RETIREMENT_DUE" : null;
        if (reminderType) {
          const recipients = [employee.email, employee.manager?.email, process.env.HR_EMAIL_ADDRESS].filter((value): value is string => Boolean(value));
          events.push({ type: reminderType, eventDate: retirementDate, subject: `Retirement eligibility reminder: ${employee.name}`, body: `Employee: ${employee.name} (${employee.employeeId})\nRetirement age: ${retirementAge}\nRetirement eligibility date: ${dateLabel(retirementDate)}\n\nThis is an HR review reminder. No employment status has been changed automatically. Please review the applicable company policy and discuss the next steps with the employee.`, recipients: [...new Set(recipients)] });
        }
      }
    }
    if (employee.joiningDate) {
      const anniversary = eventDateForCurrentYear(employee.joiningDate, year);
      const joinedYear = new Date(employee.joiningDate).getUTCFullYear();
      const years = year - joinedYear;
      if (anniversary === todayKey && years >= 1) {
        events.push({ type: "WORK_ANNIVERSARY", eventDate: anniversary, subject: `Congratulations on ${years} years, ${employee.name}!`, body: `Dear ${employee.name},\n\nCongratulations on completing ${years} year${years === 1 ? "" : "s"} with the company. Thank you for your contribution and commitment.\n\nBest wishes,\nHuman Resources`, recipients: employee.email ? [employee.email] : [] });
      }
    }

    for (const event of events) {
      if (!event.recipients.length) { skipped += 1; continue; }
      for (const recipientEmail of event.recipients) {
        const eventDate = dateFromIndiaKey(event.eventDate);
        const existing = await prisma.milestoneEmail.findUnique({ where: { userId_eventType_eventDate_recipientEmail: { userId: employee.id, eventType: event.type, eventDate, recipientEmail } } });
        if (existing) continue;
        try {
          await prisma.milestoneEmail.create({ data: { userId: employee.id, eventType: event.type, eventDate, recipientEmail, subject: event.subject, body: event.body, status: "PENDING" } });
          created += 1;
        } catch (error: any) {
          if (error?.code !== "P2002") throw error;
        }
      }
    }
  }

  // Retry unsent/failed notices from prior runs, so a temporary email-provider outage does not lose a birthday or retirement notice.
  const pending = await prisma.milestoneEmail.findMany({ where: { status: { in: ["PENDING", "FAILED"] }, createdAt: { gte: new Date(Date.now() - 180 * 86_400_000) } }, orderBy: { createdAt: "asc" }, take: 500 });
  for (const log of pending) {
    try {
      const delivered = await sendEmailNotice(log.recipientEmail, log.subject, log.body);
      await prisma.milestoneEmail.update({ where: { id: log.id }, data: { status: delivered ? "SENT" : "PENDING", sentAt: delivered ? new Date() : null, lastError: delivered ? null : "Email gateway is not configured; delivery is pending.", attemptCount: { increment: 1 } } });
      if (delivered) sent += 1; else skipped += 1;
    } catch (error) {
      await prisma.milestoneEmail.update({ where: { id: log.id }, data: { status: "FAILED", lastError: error instanceof Error ? error.message.slice(0, 500) : "Email delivery failed.", attemptCount: { increment: 1 } } });
      failed += 1;
    }
  }
  await writeAudit(null, "EMPLOYEE_MILESTONE_EMAILS_PROCESSED", "MilestoneEmail", undefined, { date: todayKey, employees: employees.length, created, sent, failed, skipped });
  return NextResponse.json({ ok: true, date: todayKey, employeesChecked: employees.length, notificationsCreated: created, emailsSent: sent, failed, skipped, emailGatewayConfigured: Boolean(process.env.EMAIL_GATEWAY_URL) });
}
