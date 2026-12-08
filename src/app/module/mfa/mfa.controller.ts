import { Request, Response } from "express";
import status from "http-status";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { mfaService } from "./mfa.service";
import { CookieUtils } from "../../utils/cookie";
import AppError from "../../errorHelpers/AppError";
import { authService } from "../auth/auth.service";

export const mfaController = {
  setupTotp: catchAsync(async (req: Request, res: Response) => {
    const result = await mfaService.setupTotp(req.user!.userId);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "MFA setup initiated. Scan the QR code with your authenticator app.",
      data: result,
    });
  }),

  enableTotp: catchAsync(async (req: Request, res: Response) => {
    const result = await mfaService.enableTotp(req.user!.userId, req.body.code, req.ip);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "MFA enabled successfully.",
      data: result,
    });
  }),

  disableTotp: catchAsync(async (req: Request, res: Response) => {
    const result = await mfaService.disableTotp(req.user!.userId, req.body.code, req.ip);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "MFA disabled successfully.",
      data: result,
    });
  }),

  verifyLoginMfa: catchAsync(async (req: Request, res: Response) => {
    const challengeToken = CookieUtils.getCookie(req, "mfaChallengeToken");
    if (!challengeToken) {
      throw new AppError(status.UNAUTHORIZED, "MFA challenge cookie missing.");
    }

    const result = await mfaService.verifyLoginMfa(challengeToken, req.body.code, {
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
    });

    CookieUtils.clearCookie(res, "mfaChallengeToken");
    CookieUtils.setCookie(res, "accessToken", result.accessToken, authService.ACCESS_MAX_AGE_MS);
    CookieUtils.setCookie(res, "refreshToken", result.refreshToken, authService.REFRESH_MAX_AGE_MS);

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "MFA verified. Login complete.",
      data: { user: result.user },
    });
  }),
};
