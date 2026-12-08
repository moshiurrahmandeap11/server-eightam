import { Router } from "express";
import { z } from "zod";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { strictAuthRateLimiter } from "../../middleware/rateLimiter";
import { mfaController } from "./mfa.controller";

const router = Router();

const codeSchema = z.object({
  body: z.object({
    code: z.string().length(6, "Authenticator code must be 6 digits"),
  }),
});

router.post("/setup", checkAuth(), mfaController.setupTotp);
router.post("/enable", checkAuth(), validateRequest(codeSchema), mfaController.enableTotp);
router.post("/disable", checkAuth(), validateRequest(codeSchema), mfaController.disableTotp);
router.post(
  "/verify-login",
  strictAuthRateLimiter,
  validateRequest(codeSchema),
  mfaController.verifyLoginMfa
);

export const mfaRoutes = router;
