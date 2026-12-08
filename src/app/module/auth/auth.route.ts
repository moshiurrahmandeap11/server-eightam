import { Router } from "express";
import { authController } from "./auth.controller";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { authValidation } from "./auth.validation";
import { authRateLimiter, strictAuthRateLimiter } from "../../middleware/rateLimiter";
import { mfaRoutes } from "../mfa/mfa.route";

const router = Router();

router.post(
  "/register",
  authRateLimiter,
  validateRequest(authValidation.register),
  authController.register
);
router.post(
  "/verify-email",
  authRateLimiter,
  validateRequest(authValidation.verifyEmail),
  authController.verifyEmail
);
router.get(
  "/verify-email",
  authRateLimiter,
  validateRequest(authValidation.verifyEmail),
  authController.verifyEmail
);
router.post(
  "/resend-verification",
  strictAuthRateLimiter,
  validateRequest(authValidation.resendVerification),
  authController.resendVerification
);

router.post(
  "/login",
  strictAuthRateLimiter,
  validateRequest(authValidation.login),
  authController.login
);
router.post("/refresh-token", authController.refreshToken);
router.post("/logout", authController.logout);

router.post(
  "/forgot-password",
  strictAuthRateLimiter,
  validateRequest(authValidation.forgotPassword),
  authController.forgotPassword
);
router.get(
  "/verify-reset-token",
  authRateLimiter,
  validateRequest(authValidation.verifyResetToken),
  authController.verifyResetToken
);
router.post(
  "/verify-reset-token",
  authRateLimiter,
  validateRequest(authValidation.verifyResetToken),
  authController.verifyResetToken
);
router.post(
  "/reset-password",
  strictAuthRateLimiter,
  validateRequest(authValidation.resetPassword),
  authController.resetPassword
);
router.post(
  "/change-password",
  checkAuth(),
  validateRequest(authValidation.changePassword),
  authController.changePassword
);

router.get("/me", checkAuth(), authController.getMe);
router.patch("/me", checkAuth(), validateRequest(authValidation.updateMe), authController.updateMe);

router.get("/sessions", checkAuth(), authController.getSessions);
router.post(
  "/sessions/revoke",
  checkAuth(),
  validateRequest(authValidation.revokeSession),
  authController.revokeSession
);
router.post("/close-account", checkAuth(), authController.closeAccount);

router.use("/mfa", mfaRoutes);

export const authRoutes = router;
