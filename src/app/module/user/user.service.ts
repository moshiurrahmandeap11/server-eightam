import status from "http-status";
import { RoleName, UserStatus } from "../../../generated/prisma";
import { prisma } from "../../lib/prisma";
import AppError from "../../errorHelpers/AppError";
import { auditLog } from "../../utils/audit";

export const userService = {
  listUsers: async (page = 1, limit = 20, search?: string) => {
    const skip = (page - 1) * limit;
    const where = search
      ? {
          OR: [
            { email: { contains: search, mode: "insensitive" as const } },
            { displayName: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {};

    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          displayName: true,
          status: true,
          emailVerified: true,
          mfaEnabled: true,
          isVerifiedContributor: true,
          preferredLocale: true,
          createdAt: true,
          userRoles: {
            include: {
              role: { select: { name: true } },
              scopedCategory: { select: { id: true, slug: true, nameEn: true } },
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  },

  assignRole: async (
    targetUserId: string,
    roleName: RoleName,
    scopedCategoryId: string | null | undefined,
    actorId: string,
    ipAddress?: string
  ) => {
    const role = await prisma.role.findUnique({ where: { name: roleName } });
    if (!role) throw new AppError(status.NOT_FOUND, "Role not found.");

    const existing = await prisma.userRole.findFirst({
      where: {
        userId: targetUserId,
        roleId: role.id,
        scopedCategoryId: scopedCategoryId ?? null,
      },
    });
    if (existing) {
      return existing;
    }

    const assigned = await prisma.userRole.create({
      data: {
        userId: targetUserId,
        roleId: role.id,
        scopedCategoryId: scopedCategoryId ?? null,
      },
    });

    await auditLog({
      actorId,
      action: "USER_ROLE_ASSIGNED",
      objectType: "User",
      objectId: targetUserId,
      metadata: { roleName, scopedCategoryId: scopedCategoryId ?? null },
      ipAddress,
    });

    return assigned;
  },

  removeRole: async (
    targetUserId: string,
    roleName: RoleName,
    scopedCategoryId: string | null | undefined,
    actorId: string,
    ipAddress?: string
  ) => {
    const role = await prisma.role.findUnique({ where: { name: roleName } });
    if (!role) throw new AppError(status.NOT_FOUND, "Role not found.");

    await prisma.userRole.deleteMany({
      where: {
        userId: targetUserId,
        roleId: role.id,
        scopedCategoryId: scopedCategoryId ?? null,
      },
    });

    await auditLog({
      actorId,
      action: "USER_ROLE_REMOVED",
      objectType: "User",
      objectId: targetUserId,
      metadata: { roleName, scopedCategoryId: scopedCategoryId ?? null },
      ipAddress,
    });

    return { removed: true };
  },

  updateStatus: async (
    targetUserId: string,
    nextStatus: UserStatus,
    reason: string | undefined,
    actorId: string,
    ipAddress?: string
  ) => {
    const updated = await prisma.user.update({
      where: { id: targetUserId },
      data: { status: nextStatus },
      select: { id: true, email: true, status: true },
    });

    if (nextStatus !== UserStatus.ACTIVE) {
      await prisma.userSession.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await auditLog({
      actorId,
      action: "USER_STATUS_UPDATED",
      objectType: "User",
      objectId: targetUserId,
      reason,
      metadata: { status: nextStatus },
      ipAddress,
    });

    return updated;
  },

  verifyContributor: async (
    targetUserId: string,
    isVerifiedContributor: boolean,
    actorId: string,
    ipAddress?: string
  ) => {
    const updated = await prisma.user.update({
      where: { id: targetUserId },
      data: { isVerifiedContributor },
      select: { id: true, email: true, isVerifiedContributor: true },
    });

    await auditLog({
      actorId,
      action: "CONTRIBUTOR_VERIFICATION_UPDATED",
      objectType: "User",
      objectId: targetUserId,
      metadata: { isVerifiedContributor },
      ipAddress,
    });

    return updated;
  },
};
