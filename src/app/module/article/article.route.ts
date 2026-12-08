import { Router } from "express";
import { checkAuth, optionalAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { articleValidation } from "./article.validation";
import { articleController } from "./article.controller";

const router = Router();

// Public routes
router.get("/public", articleController.searchPublic);
router.get("/public/:slug", optionalAuth, articleController.getPublicBySlug);
router.get("/author/:userId", articleController.getPublicAuthorPortfolio);

// Editorial & contributor directories
router.get(
  "/editors",
  checkAuth({ requiredPermissions: ["article:review"] }),
  articleController.listEditorialStaff
);
router.get(
  "/contributors",
  checkAuth({ requiredPermissions: ["article:create_draft"] }),
  articleController.listContributors
);

// Contributor routes
router.get(
  "/my-articles",
  checkAuth({ requiredPermissions: ["article:create_draft"] }),
  articleController.getMyArticles
);
router.post(
  "/translate",
  checkAuth({ requiredPermissions: ["article:create_draft"] }),
  validateRequest(articleValidation.translate),
  articleController.translateContent
);
router.post(
  "/",
  checkAuth({ requiredPermissions: ["article:create_draft"] }),
  validateRequest(articleValidation.create),
  articleController.createDraft
);
router.patch(
  "/:id",
  checkAuth(),
  validateRequest(articleValidation.update),
  articleController.updateArticle
);
router.delete("/:id", checkAuth(), articleController.deleteArticle);
router.post(
  "/:id/submit",
  checkAuth({ requiredPermissions: ["article:submit"] }),
  articleController.submitForReview
);

// Editorial workflow routes
router.get(
  "/queue",
  checkAuth({ requiredPermissions: ["article:review"] }),
  articleController.getEditorialQueue
);
router.get("/:id/preview", checkAuth(), articleController.getPreview);
router.get(
  "/:id/versions",
  checkAuth({ requiredPermissions: ["article:review"] }),
  articleController.getVersions
);
router.post(
  "/:id/assign",
  checkAuth({ requiredPermissions: ["article:review"] }),
  validateRequest(articleValidation.assign),
  articleController.assignEditor
);
router.post(
  "/:id/internal-notes",
  checkAuth({ requiredPermissions: ["article:internal_notes"] }),
  validateRequest(articleValidation.internalNote),
  articleController.addInternalNote
);
router.get(
  "/:id/internal-notes",
  checkAuth({ requiredPermissions: ["article:internal_notes"] }),
  articleController.getInternalNotes
);
router.post(
  "/:id/review",
  checkAuth({ requiredPermissions: ["article:review"] }),
  validateRequest(articleValidation.review),
  articleController.reviewArticle
);
router.post(
  "/:id/approve",
  checkAuth({ requiredPermissions: ["article:publish"] }),
  articleController.approveArticle
);
router.post(
  "/:id/schedule",
  checkAuth({ requiredPermissions: ["article:publish"] }),
  validateRequest(articleValidation.schedule),
  articleController.scheduleArticle
);
router.post(
  "/:id/publish",
  checkAuth({ requiredPermissions: ["article:publish"] }),
  articleController.publishArticle
);
router.post(
  "/:id/unpublish",
  checkAuth({ requiredPermissions: ["article:publish"] }),
  articleController.unpublishArticle
);
router.post(
  "/:id/archive",
  checkAuth({ requiredPermissions: ["article:publish"] }),
  articleController.archiveArticle
);
router.post(
  "/:id/correction",
  checkAuth({ requiredPermissions: ["article:publish"] }),
  validateRequest(articleValidation.correction),
  articleController.publishCorrection
);

export const articleRoutes = router;
