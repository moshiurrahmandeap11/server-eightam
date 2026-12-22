import { Request, Response, Router } from "express";
import status from "http-status";
import { z } from "zod";
import { NotificationType, ReactionType, TargetType } from "../../../generated/prisma";
import { prisma } from "../../lib/prisma";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { authRateLimiter } from "../../middleware/rateLimiter";
import { sseHub } from "../../utils/sse";
import { appCache } from "../../utils/cache";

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

    if (targetType === TargetType.ARTICLE) {
      appCache.invalidatePrefix("article:public:");
      sseHub.emitArticle(targetId, "reaction_updated", {
        targetType,
        targetId,
        total,
      });

      if (action === "added") {
        const article = await prisma.article.findUnique({
          where: { id: targetId },
          select: { primaryAuthorId: true, slug: true },
        });
        if (article && article.primaryAuthorId !== userId) {
          const notif = await prisma.notification.create({
            data: {
              userId: article.primaryAuthorId,
              type: NotificationType.REACTION,
              message: `${req.user!.displayName} liked your article.`,
              referenceUrl: `/articles/${article.slug}#article-engagement`,
            },
          });
          sseHub.emitUser(article.primaryAuthorId, "notification_created", notif);
        }
      }
    } else if (targetType === TargetType.COMMENT) {
      const comment = await prisma.comment.findUnique({
        where: { id: targetId },
        select: {
          articleId: true,
          userId: true,
          article: { select: { slug: true } },
        },
      });
      if (comment) {
        sseHub.emitArticle(comment.articleId, "comment_updated", {
          articleId: comment.articleId,
          commentId: targetId,
          likeCount: total,
        });

        if (action === "added" && comment.userId && comment.userId !== userId) {
          const notif = await prisma.notification.create({
            data: {
              userId: comment.userId,
              type: NotificationType.REACTION,
              message: `${req.user!.displayName} liked your comment.`,
              referenceUrl: `/articles/${comment.article.slug}#comment-${targetId}`,
            },
          });
          sseHub.emitUser(comment.userId, "notification_created", notif);
        }
      }
    }

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: `Reaction ${action}.`,
      data: { action, reactionType: action === "removed" ? null : reactionType, total },
    });
  })
);

export const reactionRoutes = router;
