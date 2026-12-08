import { NextFunction, Request, Response } from "express";
import status from "http-status";
import AppError from "../errorHelpers/AppError";
import { CookieUtils } from "../utils/cookie";
import { jwtUtils } from "../utils/jwt";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { RoleName, UserStatus } from "../../generated/prisma";

interface ICheckAuthOptions {
  requiredPermissions?: string[];
  requiredRoles?: RoleName[];
  requireMfaIfEnabled?: boolean;
}

export const checkAuth =
  (options: ICheckAuthOptions = {}) =>
  async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const accessToken = CookieUtils.getCookie(req, "accessToken");
      if (!accessToken) {
        throw new AppError(status.UNAUTHORIZED, "Unauthorized! Authentication cookie missing.");
      }

      const verified = jwtUtils.verifyToken(accessToken, env.ACCESS_TOKEN_SECRET);
      if (!verified.success || !verified.data) {
        throw new AppError(status.UNAUTHORIZED, "Unauthorized! Invalid or expired access token.");
      }

      const { userId, sessionId } = verified.data as { userId: string; sessionId?: string };

      const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          userRoles: {
            include: {
              role: {
                include: {
                  rolePermissions: {
                    include: { permission: true },
                  },
                },
              },
            },
          },
        },
      });

      if (!user || user.status !== UserStatus.ACTIVE) {
        throw new AppError(status.UNAUTHORIZED, "Unauthorized! Account is inactive or suspended.");
      }

      let sessionMfaVerified = false;
      if (sessionId) {
        const session = await prisma.userSession.findUnique({ where: { id: sessionId } });
        if (!session || session.revokedAt || session.expiresAt < new Date()) {
          throw new AppError(status.UNAUTHORIZED, "Session expired or revoked. Please log in again.");
        }
        sessionMfaVerified = session.mfaVerified;
      }

      if (options.requireMfaIfEnabled && user.mfaEnabled && !sessionMfaVerified) {
        throw new AppError(status.FORBIDDEN, "Multi-factor authentication verification required.");
      }

      const roles = Array.from(new Set(user.userRoles.map((ur) => ur.role.name)));
      const permissions = Array.from(
        new Set(
          user.userRoles.flatMap((ur) =>
            ur.role.rolePermissions.map((rp) => rp.permission.code)
          )
        )
      );
      const scopedCategoryIds = user.userRoles
        .map((ur) => ur.scopedCategoryId)
        .filter((id): id is string => Boolean(id));

      if (options.requiredRoles?.length) {
        const hasRole = options.requiredRoles.some((r) => roles.includes(r));
        if (!hasRole) {
          throw new AppError(status.FORBIDDEN, "Forbidden! Insufficient role privileges.");
        }
      }

      if (options.requiredPermissions?.length) {
        const hasAllPerms = options.requiredPermissions.every((p) => permissions.includes(p));
        if (!hasAllPerms) {
          throw new AppError(status.FORBIDDEN, "Forbidden! Missing required permissions.");
        }
      }

      req.user = {
        userId: user.id,
        email: user.email,
        displayName: user.displayName,
        emailVerified: user.emailVerified,
        needPasswordChange: user.needPasswordChange,
        mfaVerified: sessionMfaVerified,
        roles,
        permissions,
        scopedCategoryIds,
      };

      next();
    } catch (error) {
      next(error);
    }
  };

export const optionalAuth = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const accessToken = CookieUtils.getCookie(req, "accessToken");
    if (!accessToken) return next();

    const verified = jwtUtils.verifyToken(accessToken, env.ACCESS_TOKEN_SECRET);
    if (!verified.success || !verified.data) return next();

    const { userId } = verified.data as { userId: string };
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, displayName: true, status: true, emailVerified: true },
    });

    if (user && user.status === UserStatus.ACTIVE) {
      req.user = {
        userId: user.id,
        email: user.email,
        displayName: user.displayName,
        emailVerified: user.emailVerified,
        needPasswordChange: false,
        mfaVerified: false,
        roles: [],
        permissions: [],
        scopedCategoryIds: [],
      };
    }
  } catch {
    // Ignore invalid/expired optional auth tokens on public routes
  }
  next();
};
