import { Router } from "express";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { homepageValidation } from "./homepage.validation";
import { homepageController } from "./homepage.controller";

const router = Router();

router.get("/", homepageController.getPublicHomepage);

router.put(
  "/modules",
  checkAuth({ requiredPermissions: ["homepage:curate"], requireMfaIfEnabled: true }),
  validateRequest(homepageValidation.setModule),
  homepageController.setModuleItems
);

router.post(
  "/breaking",
  checkAuth({ requiredPermissions: ["homepage:curate"], requireMfaIfEnabled: true }),
  validateRequest(homepageValidation.toggleBreaking),
  homepageController.toggleBreakingNews
);

router.delete(
  "/modules/:id",
  checkAuth({ requiredPermissions: ["homepage:curate"], requireMfaIfEnabled: true }),
  homepageController.removeModuleItem
);

export const homepageRoutes = router;
