import { Request, Response, Router } from "express";
import status from "http-status";
import { z } from "zod";
import { ArticleStatus, Locale, ReportStatus } from "../../../generated/prisma";
import { prisma } from "../../lib/prisma";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import AppError from "../../errorHelpers/AppError";
import { sanitizeRichHtml } from "../../utils/sanitize";
import { translateText } from "../../utils/translate";
import { auditLog } from "../../utils/audit";

const router = Router();

const updatePolicySchema = z.object({
  body: z.object({
    titleEn: z.string().min(2).max(200),
    titleRu: z.string().min(2).max(200),
    bodyHtmlEn: z.string().min(5),
    bodyHtmlRu: z.string().min(5),
  }),
});

const updateSettingsSchema = z.object({
  body: z.object({
    siteTitle: z.string().min(2).max(100).optional(),
    taglineEn: z.string().max(250).optional(),
    taglineRu: z.string().max(250).optional(),
    logoUrl: z.string().url().nullable().optional(),
    timezone: z.string().max(60).optional(),
    socialLinks: z.record(z.string(), z.string().url()).nullable().optional(),
    commentPolicyEn: z.string().max(1000).nullable().optional(),
    commentPolicyRu: z.string().max(1000).nullable().optional(),
    commentEditWindowMinutes: z.number().int().min(1).max(1440).optional(),
  }),
});

const translateTextSchema = z.object({
  body: z.object({
    text: z.string().min(1).max(2000),
    fromLocale: z.nativeEnum(Locale),
    toLocale: z.nativeEnum(Locale),
  }),
});

router.post(
  "/translate",
  checkAuth(),
  validateRequest(translateTextSchema),
  catchAsync(async (req: Request, res: Response) => {
    const translated = await translateText(
      req.body.text,
      req.body.fromLocale,
      req.body.toLocale
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Translated successfully.",
      data: { translatedText: translated },
    });
  })
);

// Public Policy & Settings endpoints
router.get(
  "/policies",
  catchAsync(async (_req: Request, res: Response) => {
    const pages = await prisma.policyPage.findMany({
      select: { slug: true, titleEn: true, titleRu: true, updatedAt: true },
    });
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Policy pages fetched.",
      data: pages,
    });
  })
);

router.get(
  "/policies/:slug",
  catchAsync(async (req: Request, res: Response) => {
    const page = await prisma.policyPage.findUnique({
      where: { slug: req.params.slug as string },
    });
    if (!page) throw new AppError(status.NOT_FOUND, "Policy page not found.");
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Policy page fetched.",
      data: page,
    });
  })
);

router.get(
  "/settings/public",
  catchAsync(async (_req: Request, res: Response) => {
    const settings = await prisma.siteSetting.findUnique({ where: { id: "default" } });
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Site settings fetched.",
      data: settings,
    });
  })
);

router.get(
  "/seo/urls",
  catchAsync(async (_req: Request, res: Response) => {
    const [articles, categories, policies] = await Promise.all([
      prisma.article.findMany({
        where: { status: ArticleStatus.PUBLISHED },
        select: { slug: true, updatedAt: true, publishedAt: true },
        orderBy: { publishedAt: "desc" },
      }),
      prisma.category.findMany({
        where: { isActive: true },
        select: { slug: true, updatedAt: true },
      }),
      prisma.policyPage.findMany({
        select: { slug: true, updatedAt: true },
      }),
    ]);

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "SEO sitemap URLs fetched.",
      data: { articles, categories, policies },
    });
  })
);

// Protected Admin CMS, Dashboard, Analytics & Audit Log endpoints
router.put(
  "/policies/:slug",
  checkAuth({ requiredPermissions: ["system:settings"], requireMfaIfEnabled: true }),
  validateRequest(updatePolicySchema),
  catchAsync(async (req: Request, res: Response) => {
    const slug = req.params.slug as string;
    const updated = await prisma.policyPage.upsert({
      where: { slug },
      create: {
        slug,
        titleEn: req.body.titleEn,
        titleRu: req.body.titleRu,
        bodyHtmlEn: sanitizeRichHtml(req.body.bodyHtmlEn),
        bodyHtmlRu: sanitizeRichHtml(req.body.bodyHtmlRu),
      },
      update: {
        titleEn: req.body.titleEn,
        titleRu: req.body.titleRu,
        bodyHtmlEn: sanitizeRichHtml(req.body.bodyHtmlEn),
        bodyHtmlRu: sanitizeRichHtml(req.body.bodyHtmlRu),
      },
    });

    await auditLog({
      actorId: req.user!.userId,
      action: "POLICY_PAGE_UPDATED",
      objectType: "PolicyPage",
      objectId: slug,
      ipAddress: req.ip,
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Policy page updated.",
      data: updated,
    });
  })
);

router.put(
  "/settings",
  checkAuth({ requiredPermissions: ["system:settings"], requireMfaIfEnabled: true }),
  validateRequest(updateSettingsSchema),
  catchAsync(async (req: Request, res: Response) => {
    const updated = await prisma.siteSetting.upsert({
      where: { id: "default" },
      create: { id: "default", ...req.body },
      update: req.body,
    });

    await auditLog({
      actorId: req.user!.userId,
      action: "SITE_SETTINGS_UPDATED",
      objectType: "SiteSetting",
      objectId: "default",
      ipAddress: req.ip,
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Site settings updated.",
      data: updated,
    });
  })
);

router.get(
  "/dashboard",
  checkAuth({ requiredPermissions: ["article:review"] }),
  catchAsync(async (_req: Request, res: Response) => {
    const [articleStatusCounts, pendingReviews, openReports, totalUsers, totalViewsAgg] =
      await Promise.all([
        prisma.article.groupBy({ by: ["status"], _count: { status: true } }),
        prisma.article.count({
          where: { status: { in: [ArticleStatus.SUBMITTED, ArticleStatus.IN_REVIEW] } },
        }),
        prisma.report.count({ where: { status: ReportStatus.OPEN } }),
        prisma.user.count(),
        prisma.article.aggregate({ _sum: { viewCount: true } }),
      ]);

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Admin dashboard summary fetched.",
      data: {
        articleStatusCounts,
        pendingReviews,
        openReports,
        totalUsers,
        totalViews: totalViewsAgg._sum.viewCount ?? 0,
      },
    });
  })
);

router.get(
  "/analytics",
  checkAuth({ requiredPermissions: ["article:review"] }),
  catchAsync(async (_req: Request, res: Response) => {
    const [
      popularArticles,
      categoryStats,
      totalComments,
      totalReactions,
      totalBookmarks,
      uniqueViewsTotal,
      viewsByLocationRaw,
    ] = await Promise.all([
      prisma.article.findMany({
        where: { status: ArticleStatus.PUBLISHED },
        orderBy: { viewCount: "desc" },
        take: 10,
        select: {
          id: true,
          slug: true,
          viewCount: true,
          publishedAt: true,
          translations: { select: { locale: true, headline: true } },
          category: { select: { slug: true, nameEn: true, nameRu: true } },
        },
      }),
      prisma.category.findMany({
        where: { isActive: true },
        select: {
          id: true,
          slug: true,
          nameEn: true,
          nameRu: true,
          _count: { select: { articles: { where: { status: ArticleStatus.PUBLISHED } } } },
        },
      }),
      prisma.comment.count(),
      prisma.reaction.count(),
      prisma.bookmark.count(),
      prisma.articleView.count(),
      prisma.articleView.groupBy({
        by: ["country", "city"],
        _count: { id: true },
        orderBy: { _count: { id: "desc" } },
        take: 15,
      }),
    ]);

    const viewsByLocation = viewsByLocationRaw.map((row) => ({
      country: row.country || "Unknown",
      city: row.city || null,
      views: row._count.id,
    }));

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Analytics summary fetched.",
      data: {
        popularArticles,
        categoryStats,
        uniqueViewsTotal,
        viewsByLocation,
        engagement: { totalComments, totalReactions, totalBookmarks },
      },
    });
  })
);

router.post(
  "/views/reset",
  checkAuth({ requiredPermissions: ["article:review"] }),
  catchAsync(async (req: Request, res: Response) => {
    const articleId = typeof req.body?.articleId === "string" ? req.body.articleId : undefined;

    if (articleId) {
      await Promise.all([
        prisma.articleView.deleteMany({ where: { articleId } }),
        prisma.article.update({ where: { id: articleId }, data: { viewCount: 0 } }),
      ]);
    } else {
      await Promise.all([
        prisma.articleView.deleteMany({}),
        prisma.article.updateMany({ data: { viewCount: 0 } }),
      ]);
    }

    await auditLog({
      actorId: req.user!.userId,
      action: "VIEWS_RESET",
      objectType: articleId ? "Article" : "Platform",
      objectId: articleId ?? "all",
      ipAddress: req.ip,
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: articleId ? "Article view count reset to 0." : "All article view counts reset to 0.",
    });
  })
);

router.get(
  "/audit-logs",
  checkAuth({ requiredPermissions: ["system:settings"], requireMfaIfEnabled: true }),
  catchAsync(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Math.min(Number(req.query.limit || 30), 100);
    const action = req.query.action as string | undefined;
    const where = action ? { action: { contains: action, mode: "insensitive" as const } } : {};

    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: { actor: { select: { id: true, email: true, displayName: true } } },
      }),
      prisma.auditLog.count({ where }),
    ]);

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Audit logs fetched.",
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  })
);

export const adminRoutes = router;
