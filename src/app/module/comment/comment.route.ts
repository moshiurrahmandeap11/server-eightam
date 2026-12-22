import { Request, Response, Router } from "express";
import status from "http-status";
import { z } from "zod";
import { ArticleStatus, CommentStatus, NotificationType, TargetType } from "../../../generated/prisma";
import { prisma } from "../../lib/prisma";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { checkAuth, optionalAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { authRateLimiter } from "../../middleware/rateLimiter";
import AppError from "../../errorHelpers/AppError";
import { auditLog } from "../../utils/audit";
import { sseHub } from "../../utils/sse";
import { appCache } from "../../utils/cache";

const router = Router();
const MAX_NESTING_DEPTH = 3;

const createCommentSchema = z.object({
  body: z.object({
    articleId: z.string().uuid(),
    parentCommentId: z.string().uuid().nullable().optional(),
    body: z.string().min(1).max(2000),
    guestName: z.string().trim().min(2).max(60).optional(),
    guestEmail: z.string().trim().email().max(120).optional().or(z.literal("")),
  }),
});

const editCommentSchema = z.object({
  body: z.object({
    body: z.string().min(1).max(2000),
  }),
});

const moderateCommentSchema = z.object({
  body: z.object({
    status: z.enum(["VISIBLE", "HIDDEN", "REMOVED"]),
    moderationNote: z.string().max(500).optional(),
  }),
});

async function getCommentDepth(parentId: string): Promise<number> {
  let depth = 1;
  let currentId: string | null = parentId;
  while (currentId && depth <= MAX_NESTING_DEPTH + 1) {
    const parent: { parentCommentId: string | null } | null = await prisma.comment.findUnique({
      where: { id: currentId },
      select: { parentCommentId: true },
    });
    if (!parent?.parentCommentId) break;
    depth++;
    currentId = parent.parentCommentId;
  }
  return depth;
}

router.get(
  "/article/:articleId",
  catchAsync(async (req: Request, res: Response) => {
    const articleId = req.params.articleId as string;
    const sort = (req.query.sort as string) || "newest";

    const comments = await prisma.comment.findMany({
      where: { articleId, status: CommentStatus.VISIBLE },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        articleId: true,
        userId: true,
        guestName: true,
        parentCommentId: true,
        body: true,
        status: true,
        isEdited: true,
        createdAt: true,
        user: { select: { id: true, displayName: true, isVerifiedContributor: true } },
      },
    });

    const commentIds = comments.map((c) => c.id);
    const reactionCounts = await prisma.reaction.groupBy({
      by: ["targetId"],
      where: { targetType: TargetType.COMMENT, targetId: { in: commentIds } },
      _count: { targetId: true },
    });
    const countMap = new Map(reactionCounts.map((r) => [r.targetId, r._count.targetId]));

    const enriched = comments.map((c) => ({
      ...c,
      likeCount: countMap.get(c.id) ?? 0,
    }));

    if (sort === "most_liked") {
      enriched.sort((a, b) => b.likeCount - a.likeCount);
    }

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Comments fetched successfully.",
      data: { defaultSort: "newest", sort, items: enriched },
    });
  })
);

router.post(
  "/",
  authRateLimiter,
  optionalAuth,
  validateRequest(createCommentSchema),
  catchAsync(async (req: Request, res: Response) => {
    const { articleId, parentCommentId, body, guestName, guestEmail } = req.body;
    const isAuthenticated = Boolean(req.user?.userId);

    if (!isAuthenticated && (!guestName || guestName.trim().length < 2)) {
      throw new AppError(status.BAD_REQUEST, "Name is required to post as a guest.");
    }

    const article = await prisma.article.findUnique({ where: { id: articleId } });
    if (!article || article.status !== ArticleStatus.PUBLISHED) {
      throw new AppError(status.NOT_FOUND, "Published article not found.");
    }
    if (!article.commentsEnabled) {
      throw new AppError(status.FORBIDDEN, "Comments are closed on this article.");
    }

    let parentAuthorId: string | null = null;
    if (parentCommentId) {
      const parent = await prisma.comment.findUnique({ where: { id: parentCommentId } });
      if (!parent || parent.articleId !== articleId) {
        throw new AppError(status.BAD_REQUEST, "Invalid parent comment.");
      }
      const depth = await getCommentDepth(parentCommentId);
      if (depth >= MAX_NESTING_DEPTH) {
        throw new AppError(
          status.BAD_REQUEST,
          `Maximum reply nesting depth (${MAX_NESTING_DEPTH}) reached.`
        );
      }
      parentAuthorId = parent.userId;
    }

    const resolvedGuestName = isAuthenticated ? null : guestName.trim();
    const commenterName = isAuthenticated ? req.user!.displayName : resolvedGuestName!;

    const comment = await prisma.comment.create({
      data: {
        articleId,
        userId: req.user?.userId ?? null,
        guestName: resolvedGuestName,
        guestEmail: isAuthenticated ? null : guestEmail?.trim() || null,
        parentCommentId: parentCommentId ?? null,
        body: body.trim(),
        status: article.preModerateComments ? CommentStatus.PENDING : CommentStatus.VISIBLE,
      },
      select: {
        id: true,
        articleId: true,
        userId: true,
        guestName: true,
        parentCommentId: true,
        body: true,
        status: true,
        isEdited: true,
        createdAt: true,
        user: { select: { id: true, displayName: true, isVerifiedContributor: true } },
      },
    });

    if (parentAuthorId && parentAuthorId !== req.user?.userId) {
      const notif = await prisma.notification.create({
        data: {
          userId: parentAuthorId,
          type: NotificationType.COMMENT_REPLY,
          message: `${commenterName} replied to your comment.`,
          referenceUrl: `/articles/${article.slug}#comment-${comment.id}`,
        },
      });
      sseHub.emitUser(parentAuthorId, "notification_created", notif);
    }

    if (
      article.primaryAuthorId !== req.user?.userId &&
      article.primaryAuthorId !== parentAuthorId
    ) {
      const authorNotif = await prisma.notification.create({
        data: {
          userId: article.primaryAuthorId,
          type: NotificationType.ARTICLE_COMMENT,
          message: `${commenterName} commented on your article.`,
          referenceUrl: `/articles/${article.slug}#comment-${comment.id}`,
        },
      });
      sseHub.emitUser(article.primaryAuthorId, "notification_created", authorNotif);
    }

    sseHub.emitArticle(articleId, "comment_updated", { articleId, commentId: comment.id });
    appCache.invalidatePrefix(`article:public:${article.slug}`);

    sendResponse(res, {
      httpStatusCode: status.CREATED,
      success: true,
      message: article.preModerateComments
        ? "Comment submitted for moderation."
        : "Comment posted successfully.",
      data: comment,
    });
  })
);

router.patch(
  "/:id",
  checkAuth({ requiredPermissions: ["comment:create"] }),
  validateRequest(editCommentSchema),
  catchAsync(async (req: Request, res: Response) => {
    const comment = await prisma.comment.findUnique({ where: { id: req.params.id as string } });
    if (!comment) throw new AppError(status.NOT_FOUND, "Comment not found.");
    if (comment.userId !== req.user!.userId) {
      throw new AppError(status.FORBIDDEN, "You can only edit your own comments.");
    }

    const settings = await prisma.siteSetting.findUnique({ where: { id: "default" } });
    const windowMs = (settings?.commentEditWindowMinutes ?? 15) * 60 * 1000;
    if (Date.now() - comment.createdAt.getTime() > windowMs) {
      throw new AppError(status.FORBIDDEN, "Comment edit window has expired.");
    }

    const updated = await prisma.comment.update({
      where: { id: comment.id },
      data: { body: req.body.body.trim(), isEdited: true, editedAt: new Date() },
    });

    sseHub.emitArticle(comment.articleId, "comment_updated", {
      articleId: comment.articleId,
      commentId: comment.id,
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Comment updated successfully.",
      data: updated,
    });
  })
);

router.delete(
  "/:id",
  checkAuth({ requiredPermissions: ["comment:create"] }),
  catchAsync(async (req: Request, res: Response) => {
    const comment = await prisma.comment.findUnique({ where: { id: req.params.id as string } });
    if (!comment) throw new AppError(status.NOT_FOUND, "Comment not found.");

    const isModerator = req.user!.permissions.includes("comment:moderate");
    if (comment.userId !== req.user!.userId && !isModerator) {
      throw new AppError(status.FORBIDDEN, "Not authorized to delete this comment.");
    }

    await prisma.comment.update({
      where: { id: comment.id },
      data: { status: CommentStatus.REMOVED },
    });

    sseHub.emitArticle(comment.articleId, "comment_updated", {
      articleId: comment.articleId,
      commentId: comment.id,
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Comment removed successfully.",
    });
  })
);

router.patch(
  "/:id/moderate",
  checkAuth({ requiredPermissions: ["comment:moderate"] }),
  validateRequest(moderateCommentSchema),
  catchAsync(async (req: Request, res: Response) => {
    const updated = await prisma.comment.update({
      where: { id: req.params.id as string },
      data: {
        status: req.body.status as CommentStatus,
        moderationNote: req.body.moderationNote ?? null,
      },
    });

    await auditLog({
      actorId: req.user!.userId,
      action: `COMMENT_${req.body.status}`,
      objectType: "Comment",
      objectId: updated.id,
      reason: req.body.moderationNote,
      ipAddress: req.ip,
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Comment moderation applied.",
      data: updated,
    });
  })
);

export const commentRoutes = router;
