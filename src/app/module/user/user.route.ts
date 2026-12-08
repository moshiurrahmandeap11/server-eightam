import { Router } from "express";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { userValidation } from "./user.validation";
import { userController } from "./user.controller";

const router = Router();

router.get(
  "/",
  checkAuth({ requiredPermissions: ["user:manage_roles"], requireMfaIfEnabled: true }),
  userController.listUsers
);

router.post(
  "/:id/roles",
  checkAuth({ requiredPermissions: ["user:manage_roles"], requireMfaIfEnabled: true }),
  validateRequest(userValidation.assignRole),
  userController.assignRole
);

router.delete(
  "/:id/roles",
  checkAuth({ requiredPermissions: ["user:manage_roles"], requireMfaIfEnabled: true }),
  validateRequest(userValidation.removeRole),
  userController.removeRole
);

router.patch(
  "/:id/status",
  checkAuth({ requiredPermissions: ["user:manage_roles"], requireMfaIfEnabled: true }),
  validateRequest(userValidation.updateStatus),
  userController.updateStatus
);

router.patch(
  "/:id/verify-contributor",
  checkAuth({ requiredPermissions: ["user:manage_roles"], requireMfaIfEnabled: true }),
  validateRequest(userValidation.verifyContributor),
  userController.verifyContributor
);

export const userRoutes = router;
