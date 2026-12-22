import status from "http-status";
import { Locale, RoleName, TokenType, UserStatus } from "../../../generated/prisma";
import { prisma } from "../../lib/prisma";
import AppError from "../../errorHelpers/AppError";
import { bcryptUtils } from "../../utils/bcrypt";
import { tokenUtils } from "../../utils/token";
import { jwtUtils } from "../../utils/jwt";
import { env } from "../../config/env";
import { sendEmail } from "../../utils/email";
import { auditLog } from "../../utils/audit";

const ACCESS_MAX_AGE_MS = 15 * 60 * 1000;
const REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

interface IAuthContext {
  ipAddress?: string;
  userAgent?: string;
}

const buildVerificationLink = (rawToken: string, locale: Locale) => {
  const langPrefix = locale === Locale.RU ? "ru" : "en";
  return `${env.FRONTEND_URL}/${langPrefix}/verify-email?token=${rawToken}`;
};

const buildResetLink = (rawToken: string, locale: Locale) => {
  const langPrefix = locale === Locale.RU ? "ru" : "en";
  return `${env.FRONTEND_URL}/${langPrefix}/reset-password?token=${rawToken}`;
};

const createSessionAndTokens = async (
  userId: string,
  email: string,
  mfaVerified: boolean,
  ctx: IAuthContext
) => {
  const rawRefreshSecret = tokenUtils.generateRawToken(32);
  const refreshHash = tokenUtils.hashToken(rawRefreshSecret);
  const expiresAt = new Date(Date.now() + REFRESH_MAX_AGE_MS);

  const session = await prisma.userSession.create({
    data: {
      userId,
      refreshTokenHash: refreshHash,
      userAgent: ctx.userAgent,
      ipAddress: ctx.ipAddress,
      mfaVerified,
      expiresAt,
    },
  });

  const accessToken = jwtUtils.signToken(
    { userId, email, sessionId: session.id },
    env.ACCESS_TOKEN_SECRET,
    env.ACCESS_TOKEN_EXPIRES_IN
  );

  const refreshToken = jwtUtils.signToken(
    { userId, sessionId: session.id, secret: rawRefreshSecret },
    env.REFRESH_TOKEN_SECRET,
    env.REFRESH_TOKEN_EXPIRES_IN
  );

  return { accessToken, refreshToken, session };
};

export const authService = {
  ACCESS_MAX_AGE_MS,
  REFRESH_MAX_AGE_MS,

  register: async (
    payload: { email: string; password: string; displayName: string; preferredLocale?: Locale },
    ctx: IAuthContext
  ) => {
    const email = payload.email.toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError(status.CONFLICT, "An account with this email already exists.");
    }

    const readerRole = await prisma.role.findUnique({
      where: { name: RoleName.REGISTERED_READER },
    });
    if (!readerRole) {
      throw new AppError(status.INTERNAL_SERVER_ERROR, "Default reader role not seeded.");
    }

    const passwordHash = await bcryptUtils.hashPassword(payload.password);
    const locale = payload.preferredLocale ?? Locale.EN;

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        displayName: payload.displayName.trim(),
        preferredLocale: locale,
        profile: { create: {} },
        userRoles: { create: { roleId: readerRole.id } },
      },
    });

    const rawToken = tokenUtils.generateRawToken(32);
    await prisma.verificationToken.create({
      data: {
        userId: user.id,
        tokenHash: tokenUtils.hashToken(rawToken),
        type: TokenType.EMAIL_VERIFICATION,
        expiresAt: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
      },
    });

    const verifyUrl = buildVerificationLink(rawToken, locale);
    void sendEmail({
      to: user.email,
      subject: locale === Locale.RU ? "STNN reports — Подтвердите email" : "STNN reports — Verify your email",
      templateName: "verification-email",
      templateData: { displayName: user.displayName, verifyUrl, locale },
    }).catch((err) => console.error("[email] register verification failed:", err?.message || err));

    await auditLog({
      actorId: user.id,
      action: "USER_REGISTERED",
      objectType: "User",
      objectId: user.id,
      ipAddress: ctx.ipAddress,
    });

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      emailVerified: user.emailVerified,
    };
  },

  verifyEmail: async (rawToken: string, ctx: IAuthContext) => {
    const tokenHash = tokenUtils.hashToken(rawToken);
    const record = await prisma.verificationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record || record.type !== TokenType.EMAIL_VERIFICATION || record.expiresAt < new Date()) {
      throw new AppError(status.BAD_REQUEST, "Invalid or expired verification link.");
    }

    if (record.usedAt) {
      if (record.user.emailVerified) {
        return { verified: true };
      }
      throw new AppError(status.BAD_REQUEST, "Invalid or expired verification link.");
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        data: { emailVerified: true },
      }),
      prisma.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);

    await auditLog({
      actorId: record.userId,
      action: "EMAIL_VERIFIED",
      objectType: "User",
      objectId: record.userId,
      ipAddress: ctx.ipAddress,
    });

    return { verified: true };
  },

  resendVerificationEmail: async (emailInput: string) => {
    const email = emailInput.toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || user.emailVerified) {
      return { sent: true };
    }

    await prisma.verificationToken.updateMany({
      where: { userId: user.id, type: TokenType.EMAIL_VERIFICATION, usedAt: null },
      data: { usedAt: new Date() },
    });

    const rawToken = tokenUtils.generateRawToken(32);
    await prisma.verificationToken.create({
      data: {
        userId: user.id,
        tokenHash: tokenUtils.hashToken(rawToken),
        type: TokenType.EMAIL_VERIFICATION,
        expiresAt: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
      },
    });

    const verifyUrl = buildVerificationLink(rawToken, user.preferredLocale);
    void sendEmail({
      to: user.email,
      subject:
        user.preferredLocale === Locale.RU
          ? "STNN reports — Подтвердите email"
          : "STNN reports — Verify your email",
      templateName: "verification-email",
      templateData: { displayName: user.displayName, verifyUrl, locale: user.preferredLocale },
    }).catch((err) => console.error("[email] resend verification failed:", err?.message || err));

    return { sent: true };
  },

  login: async (
    payload: { email: string; password: string },
    ctx: IAuthContext
  ) => {
    const email = payload.email.toLowerCase().trim();
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        userRoles: { include: { role: true } },
      },
    });

    if (!user) {
      throw new AppError(status.UNAUTHORIZED, "Invalid email or password.");
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new AppError(status.FORBIDDEN, "Your account is suspended or inactive.");
    }

    const isPasswordValid = await bcryptUtils.comparePassword(payload.password, user.passwordHash);
    if (!isPasswordValid) {
      await auditLog({
        actorId: user.id,
        action: "LOGIN_FAILED",
        objectType: "User",
        objectId: user.id,
        ipAddress: ctx.ipAddress,
      });
      throw new AppError(status.UNAUTHORIZED, "Invalid email or password.");
    }

    if (!user.emailVerified) {
      throw new AppError(status.FORBIDDEN, "Please verify your email address before logging in.");
    }

    if (user.mfaEnabled) {
      const mfaChallengeToken = jwtUtils.signToken(
        { userId: user.id, purpose: "mfa_login" },
        env.ACCESS_TOKEN_SECRET,
        "5m"
      );
      return {
        mfaRequired: true,
        mfaChallengeToken,
        accessToken: null,
        refreshToken: null,
        user: null,
      };
    }

    const { accessToken, refreshToken } = await createSessionAndTokens(
      user.id,
      user.email,
      false,
      ctx
    );

    await auditLog({
      actorId: user.id,
      action: "LOGIN_SUCCESS",
      objectType: "User",
      objectId: user.id,
      ipAddress: ctx.ipAddress,
    });

    return {
      mfaRequired: false,
      mfaChallengeToken: null,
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

  refreshToken: async (rawRefreshJwt: string, ctx: IAuthContext) => {
    const verified = jwtUtils.verifyToken(rawRefreshJwt, env.REFRESH_TOKEN_SECRET);
    if (!verified.success || !verified.data) {
      throw new AppError(status.UNAUTHORIZED, "Invalid or expired refresh token.");
    }

    const { userId, sessionId, secret } = verified.data as {
      userId: string;
      sessionId: string;
      secret: string;
    };

    const session = await prisma.userSession.findUnique({
      where: { id: sessionId },
      include: { user: true },
    });

    if (
      !session ||
      session.userId !== userId ||
      session.revokedAt ||
      session.expiresAt < new Date() ||
      session.user.status !== UserStatus.ACTIVE
    ) {
      throw new AppError(status.UNAUTHORIZED, "Refresh session expired or revoked.");
    }

    if (session.refreshTokenHash !== tokenUtils.hashToken(secret)) {
      await prisma.userSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new AppError(status.UNAUTHORIZED, "Refresh token reuse detected. Session revoked.");
    }

    const nextSecret = tokenUtils.generateRawToken(32);
    const nextExpires = new Date(Date.now() + REFRESH_MAX_AGE_MS);

    await prisma.userSession.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: tokenUtils.hashToken(nextSecret),
        expiresAt: nextExpires,
        ipAddress: ctx.ipAddress,
        userAgent: ctx.userAgent,
      },
    });

    const newAccessToken = jwtUtils.signToken(
      { userId: session.user.id, email: session.user.email, sessionId: session.id },
      env.ACCESS_TOKEN_SECRET,
      env.ACCESS_TOKEN_EXPIRES_IN
    );

    const newRefreshToken = jwtUtils.signToken(
      { userId: session.user.id, sessionId: session.id, secret: nextSecret },
      env.REFRESH_TOKEN_SECRET,
      env.REFRESH_TOKEN_EXPIRES_IN
    );

    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
  },

  logout: async (rawRefreshJwt: string | undefined, ctx: IAuthContext) => {
    if (!rawRefreshJwt) return;
    const verified = jwtUtils.verifyToken(rawRefreshJwt, env.REFRESH_TOKEN_SECRET);
    if (verified.success && verified.data?.sessionId) {
      await prisma.userSession.updateMany({
        where: { id: verified.data.sessionId as string, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await auditLog({
        actorId: (verified.data.userId as string) ?? null,
        action: "LOGOUT",
        objectType: "UserSession",
        objectId: verified.data.sessionId as string,
        ipAddress: ctx.ipAddress,
      });
    }
  },

  forgotPassword: async (emailInput: string, ctx: IAuthContext) => {
    const email = emailInput.toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || user.status !== UserStatus.ACTIVE) {
      return { sent: true };
    }

    await prisma.verificationToken.updateMany({
      where: { userId: user.id, type: TokenType.PASSWORD_RESET, usedAt: null },
      data: { usedAt: new Date() },
    });

    const rawToken = tokenUtils.generateRawToken(32);
    await prisma.verificationToken.create({
      data: {
        userId: user.id,
        tokenHash: tokenUtils.hashToken(rawToken),
        type: TokenType.PASSWORD_RESET,
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
    });

    const resetUrl = buildResetLink(rawToken, user.preferredLocale);
    void sendEmail({
      to: user.email,
      subject:
        user.preferredLocale === Locale.RU
          ? "STNN reports — Сброс пароля"
          : "STNN reports — Reset your password",
      templateName: "forgot-password",
      templateData: { displayName: user.displayName, resetUrl, locale: user.preferredLocale },
    }).catch((err) => console.error("[email] password reset failed:", err?.message || err));

    await auditLog({
      actorId: user.id,
      action: "PASSWORD_RESET_REQUESTED",
      objectType: "User",
      objectId: user.id,
      ipAddress: ctx.ipAddress,
    });

    return { sent: true };
  },

  verifyResetToken: async (rawToken: string) => {
    const record = await prisma.verificationToken.findUnique({
      where: { tokenHash: tokenUtils.hashToken(rawToken) },
    });
    if (
      !record ||
      record.type !== TokenType.PASSWORD_RESET ||
      record.usedAt ||
      record.expiresAt < new Date()
    ) {
      throw new AppError(status.BAD_REQUEST, "Invalid or expired password reset link.");
    }
    return { valid: true };
  },

  resetPassword: async (rawToken: string, newPassword: string, ctx: IAuthContext) => {
    const record = await prisma.verificationToken.findUnique({
      where: { tokenHash: tokenUtils.hashToken(rawToken) },
    });
    if (
      !record ||
      record.type !== TokenType.PASSWORD_RESET ||
      record.usedAt ||
      record.expiresAt < new Date()
    ) {
      throw new AppError(status.BAD_REQUEST, "Invalid or expired password reset link.");
    }

    const passwordHash = await bcryptUtils.hashPassword(newPassword);

    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash, needPasswordChange: false },
      }),
      prisma.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.userSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await auditLog({
      actorId: record.userId,
      action: "PASSWORD_RESET_COMPLETED",
      objectType: "User",
      objectId: record.userId,
      ipAddress: ctx.ipAddress,
    });

    return { reset: true };
  },

  changePassword: async (
    userId: string,
    payload: { currentPassword: string; newPassword: string },
    ctx: IAuthContext
  ) => {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new AppError(status.NOT_FOUND, "User not found.");
    }

    const isMatch = await bcryptUtils.comparePassword(payload.currentPassword, user.passwordHash);
    if (!isMatch) {
      throw new AppError(status.BAD_REQUEST, "Current password is incorrect.");
    }

    const passwordHash = await bcryptUtils.hashPassword(payload.newPassword);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash, needPasswordChange: false },
    });

    await auditLog({
      actorId: userId,
      action: "PASSWORD_CHANGED",
      objectType: "User",
      objectId: userId,
      ipAddress: ctx.ipAddress,
    });

    return { changed: true };
  },

  getMe: async (userId: string) => {
    const user = await prisma.user.findUnique({
      where: { id: userId },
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
        profile: true,
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
            scopedCategory: {
              select: { id: true, slug: true, nameEn: true, nameRu: true },
            },
          },
        },
      },
    });

    if (!user) {
      throw new AppError(status.NOT_FOUND, "User not found.");
    }

    const roles = Array.from(new Set(user.userRoles.map((ur) => ur.role.name)));
    const permissions = Array.from(
      new Set(
        user.userRoles.flatMap((ur) => ur.role.rolePermissions.map((rp) => rp.permission.code))
      )
    );

    return {
      ...user,
      roles,
      permissions,
    };
  },

  updateMe: async (userId: string, payload: Record<string, any>) => {
    const { displayName, preferredLocale, ...profileFields } = payload;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(displayName !== undefined ? { displayName } : {}),
        ...(preferredLocale !== undefined ? { preferredLocale } : {}),
        profile: {
          upsert: {
            create: profileFields,
            update: profileFields,
          },
        },
      },
      select: {
        id: true,
        email: true,
        displayName: true,
        preferredLocale: true,
        profile: true,
      },
    });

    return updated;
  },

  getSessions: async (userId: string) => {
    return prisma.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        mfaVerified: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
  },

  revokeSession: async (userId: string, sessionId: string) => {
    const result = await prisma.userSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count === 0) {
      throw new AppError(status.NOT_FOUND, "Active session not found.");
    }
    return { revoked: true };
  },

  requestAccountClosure: async (userId: string, ctx: IAuthContext) => {
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { status: UserStatus.DELETED, deletionRequestedAt: new Date() },
      }),
      prisma.userSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await auditLog({
      actorId: userId,
      action: "ACCOUNT_CLOSURE_REQUESTED",
      objectType: "User",
      objectId: userId,
      ipAddress: ctx.ipAddress,
    });

    return { closed: true };
  },

  createSessionAndTokens,
};
