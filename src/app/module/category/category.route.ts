import { Router } from "express";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { categoryValidation } from "./category.validation";
import { categoryController } from "./category.controller";

const router = Router();

router.get("/", categoryController.listPublic);
router.get(
  "/admin/all",
  checkAuth({ requiredPermissions: ["category:manage"], requireMfaIfEnabled: true }),
  categoryController.listAllAdmin
);
router.get("/:slug", categoryController.getBySlugPublic);

router.post(
  "/",
  checkAuth({ requiredPermissions: ["category:manage"], requireMfaIfEnabled: true }),
  validateRequest(categoryValidation.create),
  categoryController.create
);

router.patch(
  "/reorder",
  checkAuth({ requiredPermissions: ["category:manage"], requireMfaIfEnabled: true }),
  validateRequest(categoryValidation.reorder),
  categoryController.reorder
);

router.patch(
  "/:id",
  checkAuth({ requiredPermissions: ["category:manage"], requireMfaIfEnabled: true }),
  validateRequest(categoryValidation.update),
  categoryController.update
);

router.delete(
  "/:id",
  checkAuth({ requiredPermissions: ["category:manage"], requireMfaIfEnabled: true }),
  categoryController.deactivate
);

export const categoryRoutes = router;
