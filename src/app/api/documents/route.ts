import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canManageEmployees } from "@/lib/permissions";
import { writeAudit } from "@/lib/audit";

export const runtime = "nodejs";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const allowedMime = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);
const allowedCategories = new Set(["PHOTO", "SIGNATURE", "EDUCATION", "PAN", "AADHAAR", "BANK_PROOF", "PREVIOUS_SALARY_SLIP", "PREVIOUS_APPOINTMENT_LETTER", "EXPERIENCE_LETTER", "RELIEVING_LETTER", "MEDICAL_CERTIFICATE", "HR_LIBRARY", "POLICY_DOCUMENT", "FORM_DOCUMENT", "PAYSLIP", "OTHER"]);

export async function POST(request: NextRequest) {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const form = await request.formData();
    const file = form.get("file");
    const targetUserId = String(form.get("userId") || actor.id);
    const category = String(form.get("category") || "OTHER").toUpperCase();
    if (!canManageEmployees(actor.role) && targetUserId !== actor.id) return NextResponse.json({ error: "You can upload documents only to your own profile." }, { status: 403 });
    if (!allowedCategories.has(category)) return NextResponse.json({ error: "Unsupported document category." }, { status: 400 });
    if (!(file instanceof File) || file.size <= 0 || file.size > MAX_FILE_SIZE || !allowedMime.has(file.type)) return NextResponse.json({ error: "Upload a PDF, JPG, PNG, WEBP or DOCX file up to 10 MB." }, { status: 400 });
    const target = await prisma.user.findUnique({ where: { id: targetUserId }, select: { id: true, role: true } });
    if (!target || target.role === "SUPER_ADMIN" && actor.role !== "SUPER_ADMIN") return NextResponse.json({ error: "Employee profile not found or access denied." }, { status: 404 });
    if (actor.role === "HR" && !["EMPLOYEE", "EXECUTIVE", "MANAGER"].includes(target.role)) return NextResponse.json({ error: "HR cannot upload documents to this account." }, { status: 403 });
    const extension = path.extname(file.name).replace(/[^a-zA-Z0-9.]/g, "").slice(0, 12);
    const storedName = `${randomUUID()}${extension}`;
    const directory = path.join(process.cwd(), "private-uploads");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, storedName), Buffer.from(await file.arrayBuffer()), { flag: "wx" });
    const document = await prisma.employeeDocument.create({ data: { userId: targetUserId, uploadedById: actor.id, category, originalName: file.name.slice(0, 180), storedName, mimeType: file.type, sizeBytes: file.size } });
    await writeAudit(actor.id, "EMPLOYEE_DOCUMENT_UPLOADED", "EmployeeDocument", document.id, { category, userId: targetUserId });
    return NextResponse.json({ ok: true, document: { id: document.id, category, originalName: document.originalName, mimeType: document.mimeType, sizeBytes: document.sizeBytes } }, { status: 201 });
  } catch (error) {
    console.error("document-upload", error);
    return NextResponse.json({ error: "Unable to upload document. Ensure server storage is writable." }, { status: 500 });
  }
}
