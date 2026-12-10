import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";

export const runtime = "nodejs";
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const document = await prisma.employeeDocument.findUnique({ where: { id }, include: { user: { select: { role: true } } } });
  if (!document) return NextResponse.json({ error: "Document not found." }, { status: 404 });
  const own = document.userId === actor.id;
  const admin = ["SUPER_ADMIN", "ADMIN"].includes(actor.role);
  const hrAllowed = actor.role === "HR" && ["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(document.user.role);
  if (!own && !admin && !hrAllowed) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const filePath = path.join(process.cwd(), "private-uploads", path.basename(document.storedName));
    const bytes = await readFile(filePath);
    return new NextResponse(bytes, { headers: { "Content-Type": document.mimeType, "Content-Length": String(bytes.byteLength), "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(document.originalName)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return NextResponse.json({ error: "Stored document is unavailable on this server." }, { status: 404 });
  }
}
