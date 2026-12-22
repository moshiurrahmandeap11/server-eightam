import status from "http-status";
import { generateSecret, generateURI, verifySync } from "otplib";
import QRCode from "qrcode";
import AppError from "../../errorHelpers/AppError";
import { prisma } from "../../lib/prisma";
import { jwtUtils } from "../../utils/jwt";
import { env } from "../../config/env";
import { authService } from "../auth/auth.service";
import { auditLog } from "../../utils/audit";

export const mfaService = {
  setupTotp: async (userId: string) => {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError(status.NOT_FOUND, "User not found.");

    const secret = generateSecret();
    const otpauthUrl = generateURI({
      issuer: "STNN reports",
      label: user.email,
      secret,
    });

    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: 256,
    });

    await prisma.user.update({
      where: { id: userId },
      data: { mfaSecret: secret },
    });

    return { qrCodeDataUrl, secret };
  },

  enableTotp: async (userId: string, code: string, ipAddress?: string) => {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.mfaSecret) {
      throw new AppError(status.BAD_REQUEST, "MFA setup has not been initiated.");
    }

    const result = verifySync({ token: code, secret: user.mfaSecret });
    if (!result.valid) {
      throw new AppError(status.BAD_REQUEST, "Invalid authenticator code.");
    }

    await prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: true },
    });

    await auditLog({
      actorId: userId,
      action: "MFA_ENABLED",
      objectType: "User",
      objectId: userId,
      ipAddress,
    });

    return { mfaEnabled: true };
  },

  disableTotp: async (userId: string, code: string, ipAddress?: string) => {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.mfaEnabled || !user.mfaSecret) {
      throw new AppError(status.BAD_REQUEST, "MFA is not enabled.");
    }

    const result = verifySync({ token: code, secret: user.mfaSecret });
    if (!result.valid) {
      throw new AppError(status.BAD_REQUEST, "Invalid authenticator code.");
    }

    await prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: false, mfaSecret: null },
    });

    await auditLog({
      actorId: userId,
      action: "MFA_DISABLED",
      objectType: "User",
      objectId: userId,
      ipAddress,
    });

    return { mfaEnabled: false };
  },

  verifyLoginMfa: async (
    mfaChallengeToken: string,
    code: string,
    ctx: { ipAddress?: string; userAgent?: string }
  ) => {
    const verified = jwtUtils.verifyToken(mfaChallengeToken, env.ACCESS_TOKEN_SECRET);
    if (!verified.success || !verified.data || verified.data.purpose !== "mfa_login") {
      throw new AppError(status.UNAUTHORIZED, "Invalid or expired MFA challenge.");
    }

    const userId = verified.data.userId as string;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { userRoles: { include: { role: true } } },
    });

    if (!user || !user.mfaEnabled || !user.mfaSecret) {
      throw new AppError(status.BAD_REQUEST, "MFA is not configured for this user.");
    }

    const totpCheck = verifySync({ token: code, secret: user.mfaSecret });
    if (!totpCheck.valid) {
      throw new AppError(status.UNAUTHORIZED, "Invalid authenticator code.");
    }

    const { accessToken, refreshToken } = await authService.createSessionAndTokens(
      user.id,
      user.email,
      true,
      ctx
    );

    await auditLog({
      actorId: user.id,
      action: "LOGIN_MFA_SUCCESS",
      objectType: "User",
      objectId: user.id,
      ipAddress: ctx.ipAddress,
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        roles: user.userRoles.map((ur) => ur.role.name),
        preferredLocale: user.preferredLocale,
      },
    };
  },
};
