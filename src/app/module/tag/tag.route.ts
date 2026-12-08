import { Request, Response, Router } from "express";
import status from "http-status";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { slugify } from "../../utils/slug";

const router = Router();

const createTagSchema = z.object({
  body: z.object({
    nameEn: z.string().min(2).max(60),
    nameRu: z.string().min(2).max(60),
    slug: z.string().min(2).max(80).regex(/^[a-z0-9-]+$/).optional(),
  }),
});

const updateTagSchema = z.object({
  body: z.object({
    nameEn: z.string().min(2).max(60).optional(),
    nameRu: z.string().min(2).max(60).optional(),
    isActive: z.boolean().optional(),
  }),
});

router.get(
  "/",
  catchAsync(async (req: Request, res: Response) => {
    const activeOnly = req.query.activeOnly === "true";
    const tags = await prisma.tag.findMany({
      where: activeOnly ? { isActive: true } : {},
      orderBy: { nameEn: "asc" },
    });
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Tags fetched successfully.",
      data: tags,
    });
  })
);

router.post(
  "/",
  checkAuth({ requiredPermissions: ["category:manage"] }),
  validateRequest(createTagSchema),
  catchAsync(async (req: Request, res: Response) => {
    const slug = req.body.slug || slugify(req.body.nameEn);
    const tag = await prisma.tag.create({
      data: {
        slug,
        nameEn: req.body.nameEn,
        nameRu: req.body.nameRu,
      },
    });
    sendResponse(res, {
      httpStatusCode: status.CREATED,
      success: true,
      message: "Tag created successfully.",
      data: tag,
    });
  })
);

router.patch(
  "/:id",
  checkAuth({ requiredPermissions: ["category:manage"] }),
  validateRequest(updateTagSchema),
  catchAsync(async (req: Request, res: Response) => {
    const tag = await prisma.tag.update({
      where: { id: req.params.id as string },
      data: {
        ...(req.body.nameEn !== undefined ? { nameEn: req.body.nameEn } : {}),
        ...(req.body.nameRu !== undefined ? { nameRu: req.body.nameRu } : {}),
        ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
      },
    });
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Tag updated successfully.",
      data: tag,
    });
  })
);

router.delete(
  "/:id",
  checkAuth({ requiredPermissions: ["category:manage"] }),
  catchAsync(async (req: Request, res: Response) => {
    await prisma.tag.delete({ where: { id: req.params.id as string } });
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Tag deleted successfully.",
    });
  })
);

export const tagRoutes = router;
