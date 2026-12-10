import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const holidays = await prisma.companyHoliday.findMany({ orderBy: { date: "asc" }, take: 500 });
  return NextResponse.json({ holidays });
}
export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only HR/Admin can add holidays." }, { status: 403 });
  try {
    const body = await request.json();
    const name = String(body.name ?? "").trim();
    const dateText = String(body.date ?? "");
    const date = new Date(`${dateText}T00:00:00.000Z`);
    const category = String(body.category ?? "PUBLIC_HOLIDAY");
    if (!name || name.length > 100 || !/^\d{4}-\d{2}-\d{2}$/.test(dateText) || Number.isNaN(date.getTime()) || !["PUBLIC_HOLIDAY", "FESTIVAL", "RH_OPTION"].includes(category)) return NextResponse.json({ error: "Enter a valid holiday name, date and category." }, { status: 400 });
    const holiday = await prisma.companyHoliday.create({ data: { name, date, year: date.getUTCFullYear(), category } });
    await writeAudit(actor.id, "COMPANY_HOLIDAY_ADDED", "CompanyHoliday", holiday.id, { name, date: dateText, category });
    return NextResponse.json({ ok: true, holiday }, { status: 201 });
  } catch (error: any) {
    if (error?.code === "P2002") return NextResponse.json({ error: "A holiday is already registered on this date." }, { status: 409 });
    console.error("holiday-create", error);
    return NextResponse.json({ error: "Unable to add holiday." }, { status: 500 });
  }
}
export async function DELETE(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only HR/Admin can remove holidays." }, { status: 403 });
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Holiday ID is required." }, { status: 400 });
  await prisma.companyHoliday.delete({ where: { id } });
  await writeAudit(actor.id, "COMPANY_HOLIDAY_REMOVED", "CompanyHoliday", id);
  return NextResponse.json({ ok: true });
}
