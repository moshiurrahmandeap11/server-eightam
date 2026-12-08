import { Request, Response, Router } from "express";
import status from "http-status";
import { z } from "zod";
import { ReactionType, TargetType } from "../../../generated/prisma";
import { prisma } from "../../lib/prisma";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { authRateLimiter } from "../../middleware/rateLimiter";

const router = Router();

const toggleReactionSchema = z.object({
  body: z.object({
    targetType: z.nativeEnum(TargetType),
    targetId: z.string().uuid(),
    reactionType: z.nativeEnum(ReactionType).default(ReactionType.LIKE),
  }),
});

router.post(
  "/toggle",
  authRateLimiter,
  checkAuth({ requiredPermissions: ["article:react"] }),
  validateRequest(toggleReactionSchema),
  catchAsync(async (req: Request, res: Response) => {
    const { targetType, targetId, reactionType } = req.body;
    const userId = req.user!.userId;

    const existing = await prisma.reaction.findUnique({
      where: { userId_targetType_targetId: { userId, targetType, targetId } },
    });

    let action: "added" | "updated" | "removed" = "added";
    if (!existing) {
      await prisma.reaction.create({ data: { userId, targetType, targetId, reactionType } });
    } else if (existing.reactionType === reactionType) {
      await prisma.reaction.delete({ where: { id: existing.id } });
      action = "removed";
    } else {
      await prisma.reaction.update({ where: { id: existing.id }, data: { reactionType } });
      action = "updated";
    }

    const total = await prisma.reaction.count({ where: { targetType, targetId } });
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: `Reaction ${action}.`,
      data: { action, reactionType: action === "removed" ? null : reactionType, total },
    });
  })
);

export const reactionRoutes = router;
