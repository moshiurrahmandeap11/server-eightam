import { Request, Response } from "express";
import status from "http-status";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { authService } from "./auth.service";
import { CookieUtils } from "../../utils/cookie";
import AppError from "../../errorHelpers/AppError";

const getCtx = (req: Request) => ({
  ipAddress: req.ip,
  userAgent: req.headers["user-agent"],
});

export const authController = {
  register: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.register(req.body, getCtx(req));
    sendResponse(res, {
      httpStatusCode: status.CREATED,
      success: true,
      message: "Registration successful. Please check your email to verify your account.",
      data: result,
    });
  }),

  verifyEmail: catchAsync(async (req: Request, res: Response) => {
    const token = (req.body?.token || req.query?.token) as string | undefined;
    if (!token) {
      throw new AppError(status.BAD_REQUEST, "Verification token is required.");
    }
    const result = await authService.verifyEmail(token, getCtx(req));
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Email verified successfully.",
      data: result,
    });
  }),

  resendVerification: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.resendVerificationEmail(req.body.email);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "If an unverified account exists, a verification link has been sent.",
      data: result,
    });
  }),

  login: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.login(req.body, getCtx(req));

    if (result.mfaRequired && result.mfaChallengeToken) {
      CookieUtils.setCookie(res, "mfaChallengeToken", result.mfaChallengeToken, 5 * 60 * 1000);
      return sendResponse(res, {
        httpStatusCode: status.OK,
        success: true,
        message: "MFA verification required.",
        data: { mfaRequired: true },
      });
    }

    if (result.accessToken && result.refreshToken) {
      CookieUtils.setCookie(res, "accessToken", result.accessToken, authService.ACCESS_MAX_AGE_MS);
      CookieUtils.setCookie(res, "refreshToken", result.refreshToken, authService.REFRESH_MAX_AGE_MS);
    }

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Login successful.",
      data: { mfaRequired: false, user: result.user },
    });
  }),

  refreshToken: catchAsync(async (req: Request, res: Response) => {
    const rawRefresh = CookieUtils.getCookie(req, "refreshToken");
    if (!rawRefresh) {
      throw new AppError(status.UNAUTHORIZED, "Refresh token cookie missing.");
    }

    const result = await authService.refreshToken(rawRefresh, getCtx(req));
    CookieUtils.setCookie(res, "accessToken", result.accessToken, authService.ACCESS_MAX_AGE_MS);
    CookieUtils.setCookie(res, "refreshToken", result.refreshToken, authService.REFRESH_MAX_AGE_MS);

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Token refreshed successfully.",
    });
  }),

  logout: catchAsync(async (req: Request, res: Response) => {
    const rawRefresh = CookieUtils.getCookie(req, "refreshToken");
    await authService.logout(rawRefresh, getCtx(req));

    CookieUtils.clearCookie(res, "accessToken");
    CookieUtils.clearCookie(res, "refreshToken");
    CookieUtils.clearCookie(res, "mfaChallengeToken");

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Logged out successfully.",
    });
  }),

  forgotPassword: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.forgotPassword(req.body.email, getCtx(req));
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "If an account exists with this email, a password reset link has been sent.",
      data: result,
    });
  }),

  verifyResetToken: catchAsync(async (req: Request, res: Response) => {
    const token = (req.body?.token || req.query?.token) as string | undefined;
    if (!token) {
      throw new AppError(status.BAD_REQUEST, "Reset token is required.");
    }
    const result = await authService.verifyResetToken(token);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Password reset token is valid.",
      data: result,
    });
  }),

  resetPassword: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.resetPassword(
      req.body.token,
      req.body.newPassword,
      getCtx(req)
    );
    CookieUtils.clearCookie(res, "accessToken");
    CookieUtils.clearCookie(res, "refreshToken");

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Password reset successful. Please log in with your new password.",
      data: result,
    });
  }),

  changePassword: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.changePassword(req.user!.userId, req.body, getCtx(req));
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Password changed successfully.",
      data: result,
    });
  }),

  getMe: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.getMe(req.user!.userId);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Profile fetched successfully.",
      data: result,
    });
  }),

  updateMe: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.updateMe(req.user!.userId, req.body);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Profile updated successfully.",
      data: result,
    });
  }),

  getSessions: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.getSessions(req.user!.userId);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Active sessions fetched successfully.",
      data: result,
    });
  }),

  revokeSession: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.revokeSession(req.user!.userId, req.body.sessionId);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Session revoked successfully.",
      data: result,
    });
  }),

  closeAccount: catchAsync(async (req: Request, res: Response) => {
    const result = await authService.requestAccountClosure(req.user!.userId, getCtx(req));
    CookieUtils.clearCookie(res, "accessToken");
    CookieUtils.clearCookie(res, "refreshToken");

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Account closed successfully.",
      data: result,
    });
  }),
};
