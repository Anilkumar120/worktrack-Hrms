import { prisma } from "@/lib/prisma";
export async function writeAudit(actorId: string | null, action: string, targetType: string, targetId?: string, details?: unknown) {
  await prisma.auditLog.create({ data: {
    actorId, action, targetType, targetId,
    details: details === undefined ? undefined : JSON.stringify(details),
  } });
}
