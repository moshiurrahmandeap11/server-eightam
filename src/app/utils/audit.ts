import { Prisma } from "../../generated/prisma";
import { prisma } from "../lib/prisma";

interface IAuditInput {
  actorId?: string | null;
  action: string;
  objectType: string;
  objectId?: string | null;
  reason?: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string;
}

export const auditLog = async (input: IAuditInput) => {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        objectType: input.objectType,
        objectId: input.objectId ?? null,
        reason: input.reason,
        metadata: input.metadata ?? undefined,
        ipAddress: input.ipAddress,
      },
    });
  } catch (err) {
    console.error("Failed to write audit log:", err);
  }
};
