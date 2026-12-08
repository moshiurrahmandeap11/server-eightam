import { Request, Response, Router } from "express";
import status from "http-status";
import { z } from "zod";
import { ArticleStatus, NotificationType } from "../../../generated/prisma";
import { prisma } from "../../lib/prisma";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { sseHub } from "../../utils/sse";

const router = Router();

const toggleBookmarkSchema = z.object({
  body: z.object({ articleId: z.string().uuid() }),
});

router.get(
  "/",
  checkAuth({ requiredPermissions: ["article:bookmark"] }),
  catchAsync(async (req: Request, res: Response) => {
    const bookmarks = await prisma.bookmark.findMany({
      where: {
        userId: req.user!.userId,
        article: { status: ArticleStatus.PUBLISHED },
      },
      orderBy: { createdAt: "desc" },
      include: {
        article: {
          include: {
            translations: {
              select: { locale: true, headline: true, standfirst: true, readingTimeMinutes: true },
            },
            category: { select: { slug: true, nameEn: true, nameRu: true } },
            heroMedia: { select: { url: true, altTextEn: true, altTextRu: true } },
          },
        },
      },
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Bookmarks fetched successfully.",
      data: bookmarks,
    });
  })
);

router.post(
  "/toggle",
  checkAuth({ requiredPermissions: ["article:bookmark"] }),
  validateRequest(toggleBookmarkSchema),
  catchAsync(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const { articleId } = req.body;

    const existing = await prisma.bookmark.findUnique({
      where: { userId_articleId: { userId, articleId } },
    });

    let bookmarked = true;
    if (existing) {
      await prisma.bookmark.delete({ where: { id: existing.id } });
      bookmarked = false;
    } else {
      await prisma.bookmark.create({ data: { userId, articleId } });
      const article = await prisma.article.findUnique({
        where: { id: articleId },
        select: { primaryAuthorId: true, slug: true },
      });
      if (article && article.primaryAuthorId !== userId) {
        const notif = await prisma.notification.create({
          data: {
            userId: article.primaryAuthorId,
            type: NotificationType.BOOKMARK,
            message: `${req.user!.displayName} bookmarked your article.`,
            referenceUrl: `/articles/${article.slug}#article-engagement`,
          },
        });
        sseHub.emitUser(article.primaryAuthorId, "notification_created", notif);
      }
    }

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: bookmarked ? "Article bookmarked." : "Bookmark removed.",
      data: { bookmarked },
    });
  })
);

export const bookmarkRoutes = router;
