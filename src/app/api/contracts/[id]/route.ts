import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/lib/audit";

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const contract = await prisma.employeeContract.findUnique({ where: { id } });
  if (!contract || contract.userId !== actor.id) return NextResponse.json({ error: "Contract not found." }, { status: 404 });
  const body = await request.json();
  const action = String(body.action ?? "");
  if (action === "VIEWED") {
    await prisma.employeeContract.update({ where: { id }, data: { viewedAt: new Date() } });
    return NextResponse.json({ ok: true });
  }
  if (action === "ACCEPT") {
    if (!String(body.remark ?? "").trim()) return NextResponse.json({ error: "Enter a confirmation remark before acknowledging the contract." }, { status: 400 });
    if (contract.status === "ACCEPTED") return NextResponse.json({ error: "This contract has already been acknowledged." }, { status: 409 });
    await prisma.employeeContract.update({ where: { id }, data: { status: "ACCEPTED", acceptedAt: new Date(), employeeRemark: String(body.remark).trim().slice(0, 500) } });
    await writeAudit(actor.id, "EMPLOYEE_CONTRACT_ACCEPTED", "EmployeeContract", id);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Unsupported contract action." }, { status: 400 });
}
