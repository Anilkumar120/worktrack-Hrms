import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";
const TYPES = ["LIBRARY", "POLICY", "FORM", "EVENT", "HOLIDAY_CALENDAR", "PAYROLL_LINK", "MEDICLAIM_INFO"] as const;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);
const safeUrl = (value: unknown) => {
  const text = String(value ?? "").trim();
  if (!text) return null;
  try { const url = new URL(text); return ["http:", "https:"].includes(url.protocol) ? url.toString() : null; }
  catch { return null; }
};
const resourceOutput = (resource: any) => {
  const { storedName, ...safe } = resource;
  return { ...safe, downloadUrl: storedName ? `/api/hr-portal/resources/${resource.id}/download` : null };
};

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const resources = await prisma.portalResource.findMany({ where: canManageEmployees(actor.role) ? {} : { isActive: true }, orderBy: [{ type: "asc" }, { startsAt: "asc" }, { createdAt: "desc" }], take: 500 });
  return NextResponse.json({ resources: resources.map(resourceOutput) });
}

export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only HR/Admin can publish HR portal resources." }, { status: 403 });
  let storedPath: string | null = null;
  try {
    const contentType = request.headers.get("content-type") || "";
    let body: any;
    let file: File | null = null;
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      body = Object.fromEntries([...form.entries()].filter(([key]) => key !== "file"));
      const candidate = form.get("file");
      file = candidate instanceof File && candidate.size > 0 ? candidate : null;
    } else body = await request.json();

    const type = String(body.type ?? "").toUpperCase();
    const title = String(body.title ?? "").trim();
    const description = String(body.description ?? "").trim();
    const bodyText = String(body.body ?? "").trim();
    const urlText = String(body.url ?? "").trim();
    const url = urlText ? safeUrl(urlText) : null;
    if (!TYPES.includes(type as typeof TYPES[number]) || title.length < 3 || title.length > 150 || (urlText && !url)) return NextResponse.json({ error: "Choose a valid resource type, title and an optional http(s) URL." }, { status: 400 });
    if (!url && !bodyText && !description && !file) return NextResponse.json({ error: "Add a description, content, link or file." }, { status: 400 });
    if (file && (file.size > MAX_FILE_SIZE || !ALLOWED_MIME.has(file.type))) return NextResponse.json({ error: "Upload a PDF, JPG, PNG, WEBP or DOCX file up to 10 MB." }, { status: 400 });
    const startsAt = body.startsAt ? new Date(body.startsAt) : null;
    const endsAt = body.endsAt ? new Date(body.endsAt) : null;
    if ((startsAt && Number.isNaN(startsAt.getTime())) || (endsAt && Number.isNaN(endsAt.getTime())) || (startsAt && endsAt && endsAt < startsAt)) return NextResponse.json({ error: "Enter valid event dates." }, { status: 400 });

    let storedName: string | null = null;
    if (file) {
      const extension = path.extname(file.name).replace(/[^a-zA-Z0-9.]/g, "").slice(0, 12);
      storedName = `${randomUUID()}${extension}`;
      const directory = path.join(process.cwd(), "private-uploads", "hr-portal");
      await mkdir(directory, { recursive: true });
      storedPath = path.join(directory, storedName);
      await writeFile(storedPath, Buffer.from(await file.arrayBuffer()), { flag: "wx" });
    }
    const resource = await prisma.portalResource.create({ data: {
      type, title, description: description || null, body: bodyText || null, url, startsAt, endsAt,
      year: startsAt?.getFullYear() ?? null, createdById: actor.id, storedName,
      originalName: file?.name.slice(0, 180) ?? null, mimeType: file?.type ?? null, sizeBytes: file?.size ?? null,
    } });
    await writeAudit(actor.id, "HR_PORTAL_RESOURCE_CREATED", "PortalResource", resource.id, { type, title, fileName: file?.name });
    return NextResponse.json({ ok: true, resource: resourceOutput(resource) }, { status: 201 });
  } catch (error) {
    if (storedPath) {
      const { unlink } = await import("node:fs/promises");
      await unlink(storedPath).catch(() => undefined);
    }
    console.error("hr-portal-resource-create", error);
    return NextResponse.json({ error: "Unable to publish HR portal resource." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageEmployees(actor.role)) return NextResponse.json({ error: "Only HR/Admin can update resources." }, { status: 403 });
  try {
    const body = await request.json();
    const id = String(body.id ?? "");
    if (!id) return NextResponse.json({ error: "Resource ID is required." }, { status: 400 });
    const resource = await prisma.portalResource.update({ where: { id }, data: { isActive: Boolean(body.isActive) } });
    await writeAudit(actor.id, "HR_PORTAL_RESOURCE_UPDATED", "PortalResource", id, { isActive: resource.isActive });
    return NextResponse.json({ ok: true, resource: resourceOutput(resource) });
  } catch {
    return NextResponse.json({ error: "Unable to update this resource." }, { status: 500 });
  }
}
