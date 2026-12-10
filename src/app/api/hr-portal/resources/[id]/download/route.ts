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
  const resource = await prisma.portalResource.findUnique({ where: { id } });
  if (!resource || !resource.storedName || (!resource.isActive && !canManageEmployees(actor.role))) return NextResponse.json({ error: "Resource not found." }, { status: 404 });
  try {
    const filePath = path.join(process.cwd(), "private-uploads", "hr-portal", path.basename(resource.storedName));
    const bytes = await readFile(filePath);
    return new NextResponse(bytes, { headers: {
      "Content-Type": resource.mimeType || "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(resource.originalName || resource.title)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return NextResponse.json({ error: "Stored HR document is unavailable on this server." }, { status: 404 });
  }
}
