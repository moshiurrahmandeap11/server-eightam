import { Router } from "express";
import { checkAuth } from "../../middleware/checkAuth";
import { uploadImageMiddleware } from "../../utils/multer";
import { validateRequest } from "../../middleware/validateRequest";
import { uploadValidation } from "./upload.validation";
import { uploadController } from "./upload.controller";

const router = Router();

router.post(
  "/avatar",
  checkAuth(),
  uploadImageMiddleware.single("file"),
  uploadController.uploadAvatar
);

router.post(
  "/image",
  checkAuth({ requiredPermissions: ["media:upload"] }),
  uploadImageMiddleware.single("file"),
  validateRequest(uploadValidation.uploadImage),
  uploadController.uploadImage
);

router.get(
  "/media",
  checkAuth({ requiredPermissions: ["media:upload"] }),
  uploadController.listMedia
);

router.patch(
  "/media/:id",
  checkAuth({ requiredPermissions: ["media:upload"] }),
  validateRequest(uploadValidation.updateMedia),
  uploadController.updateMedia
);

router.delete(
  "/media/:id",
  checkAuth({ requiredPermissions: ["media:upload"] }),
  uploadController.deleteMedia
);

export const uploadRoutes = router;
