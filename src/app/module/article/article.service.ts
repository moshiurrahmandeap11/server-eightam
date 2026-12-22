import { IncomingHttpHeaders } from "http";
import status from "http-status";
import {
  ArticleStatus,
  CommentStatus,
  Locale,
  NotificationType,
  RoleName,
  TargetType,
} from "../../../generated/prisma";
import AppError from "../../errorHelpers/AppError";
import { prisma } from "../../lib/prisma";
import { IRequestUser } from "../../interfaces/requestUser.interface";
import { auditLog } from "../../utils/audit";
import { estimateReadingTime, sanitizeRichHtml } from "../../utils/sanitize";
import { slugify } from "../../utils/slug";
import { translateArticleFields } from "../../utils/translate";
import { appCache } from "../../utils/cache";
import { sseHub } from "../../utils/sse";
import { buildVisitorKey, extractClientIp, resolveGeoLocation } from "../../utils/geo";

async function recordUniqueArticleView(
  articleId: string,
  viewer?: { userId?: string; ip?: string; headers?: IncomingHttpHeaders }
) {
  const headers = viewer?.headers || {};
  if (headers["x-seo-prefetch"] === "1") return;
  const ipAddress = extractClientIp(headers, viewer?.ip);
  const userAgent =
    typeof headers["user-agent"] === "string" ? headers["user-agent"].slice(0, 300) : null;
  const visitorKey = buildVisitorKey({
    userId: viewer?.userId,
    ipAddress,
    userAgent,
  });

  // Fast path: if already recorded for this visitor & article, skip geo lookup and increment
  const existing = await prisma.articleView.findUnique({
    where: { articleId_visitorKey: { articleId, visitorKey } },
    select: { id: true },
  });
  if (existing) return;

  const geo = await resolveGeoLocation(ipAddress, headers);

  try {
    await prisma.articleView.create({
      data: {
        articleId,
        userId: viewer?.userId ?? null,
        visitorKey,
        ipAddress: ipAddress !== "unknown" ? ipAddress : null,
        country: geo.country,
        region: geo.region,
        city: geo.city,
        userAgent,
      },
    });
    await prisma.article.update({
      where: { id: articleId },
      data: { viewCount: { increment: 1 } },
    });
  } catch (err: any) {
    // Ignore P2002 unique constraint race condition
    if (err?.code !== "P2002") {
      throw err;
    }
  }
}

const ensureSectionScope = (user: IRequestUser, categoryId: string) => {
  const isGlobalEditor =
    user.roles.includes(RoleName.MANAGING_EDITOR) ||
    user.roles.includes(RoleName.EDITOR_IN_CHIEF) ||
    user.roles.includes(RoleName.ADMIN);

  if (isGlobalEditor) return;

  if (
    user.roles.includes(RoleName.SECTION_EDITOR) &&
    user.scopedCategoryIds.length > 0 &&
    !user.scopedCategoryIds.includes(categoryId)
  ) {
    throw new AppError(
      status.FORBIDDEN,
      "Forbidden! You are only authorized to moderate/edit articles in your assigned section."
    );
  }
};

const generateUniqueSlug = async (headline: string): Promise<string> => {
  const base = slugify(headline).slice(0, 80);
  let candidate = base;
  let counter = 1;
  while (await prisma.article.findUnique({ where: { slug: candidate } })) {
    candidate = `${base}-${counter++}`;
  }
  return candidate;
};

const createVersionSnapshot = async (
  articleId: string,
  locale: Locale,
  editedBy: string,
  contentSnapshot: any,
  changeNote?: string,
  isMaterialCorrection = false,
  publicCorrectionNote?: string
) => {
  const lastVersion = await prisma.articleVersion.findFirst({
    where: { articleId, locale },
    orderBy: { versionNumber: "desc" },
  });
  const nextNumber = (lastVersion?.versionNumber ?? 0) + 1;

  return prisma.articleVersion.create({
    data: {
      articleId,
      locale,
      versionNumber: nextNumber,
      contentSnapshot,
      editedBy,
      changeNote,
      isMaterialCorrection,
      publicCorrectionNote,
    },
  });
};

export const articleService = {
  translateContent: async (payload: {
    fromLocale: Locale;
    toLocale: Locale;
    headline: string;
    standfirst: string;
    bodyHtml: string;
    sourcesNotes?: string | null;
  }) => {
    const translated = await translateArticleFields(payload, payload.fromLocale, payload.toLocale);
    return {
      locale: payload.toLocale,
      ...translated,
    };
  },

  createDraft: async (user: IRequestUser, payload: any, ipAddress?: string) => {
    const primaryHeadline = payload.translations[0]?.headline || "story";
    const slug = await generateUniqueSlug(primaryHeadline);

    const translationsData = payload.translations.map((t: any) => {
      const cleanHtml = sanitizeRichHtml(t.bodyHtml);
      return {
        locale: t.locale as Locale,
        headline: t.headline.trim(),
        standfirst: t.standfirst.trim(),
        bodyHtml: cleanHtml,
        sourcesNotes: t.sourcesNotes ?? null,
        intervieweeNotes: t.intervieweeNotes ?? null,
        seoTitle: t.seoTitle ?? t.headline.trim().slice(0, 160),
        seoDescription: t.seoDescription ?? t.standfirst.trim().slice(0, 320),
        readingTimeMinutes: estimateReadingTime(cleanHtml),
      };
    });

    if (translationsData.length === 1 && payload.autoTranslate !== false) {
      const src = translationsData[0];
      const targetLocale = src.locale === Locale.EN ? Locale.RU : Locale.EN;
      const translated = await translateArticleFields(src, src.locale, targetLocale);
      translationsData.push({
        locale: targetLocale,
        headline: translated.headline,
        standfirst: translated.standfirst,
        bodyHtml: translated.bodyHtml,
        sourcesNotes: translated.sourcesNotes,
        intervieweeNotes: src.intervieweeNotes,
        seoTitle: translated.headline.slice(0, 160),
        seoDescription: translated.standfirst.slice(0, 320),
        readingTimeMinutes: estimateReadingTime(translated.bodyHtml),
      });
    }

    const article = await prisma.article.create({
      data: {
        slug,
        categoryId: payload.categoryId,
        subcategoryId: payload.subcategoryId ?? null,
        primaryAuthorId: user.userId,
        heroMediaId: payload.heroMediaId ?? null,
        status: ArticleStatus.DRAFT,
        isSensitive: payload.isSensitive ?? false,
        isPhotoStory: payload.isPhotoStory ?? false,
        originalityConfirmed: payload.originalityConfirmed ?? false,
        commentsEnabled: payload.commentsEnabled ?? true,
        preModerateComments: payload.preModerateComments ?? false,
        embedUrl: payload.embedUrl ?? null,
        suggestedPublishAt: payload.suggestedPublishAt ? new Date(payload.suggestedPublishAt) : null,
        translations: { create: translationsData },
        ...(payload.coAuthorIds?.length
          ? {
              coAuthors: {
                create: payload.coAuthorIds.map((uid: string, idx: number) => ({
                  userId: uid,
                  sortOrder: idx,
                })),
              },
            }
          : {}),
        ...(payload.tagIds?.length
          ? {
              tags: {
                create: payload.tagIds.map((tid: string) => ({ tagId: tid })),
              },
            }
          : {}),
      },
      include: {
        translations: true,
        category: true,
        tags: { include: { tag: true } },
      },
    });

    await auditLog({
      actorId: user.userId,
      action: "ARTICLE_DRAFT_CREATED",
      objectType: "Article",
      objectId: article.id,
      ipAddress,
    });

    return article;
  },

  updateArticle: async (
    articleId: string,
    user: IRequestUser,
    payload: any,
    ipAddress?: string
  ) => {
    const existing = await prisma.article.findUnique({
      where: { id: articleId },
      include: { translations: true },
    });
    if (!existing) throw new AppError(status.NOT_FOUND, "Article not found.");

    const isOwner = existing.primaryAuthorId === user.userId;
    const isEditor =
      user.permissions.includes("article:review") ||
      user.permissions.includes("article:publish");

    if (!isOwner && !isEditor) {
      throw new AppError(status.FORBIDDEN, "You do not have permission to edit this article.");
    }

    if (isOwner && !isEditor) {
      if (
        existing.status !== ArticleStatus.DRAFT &&
        existing.status !== ArticleStatus.REVISION_REQUESTED
      ) {
        throw new AppError(
          status.FORBIDDEN,
          "Contributors can only edit articles in DRAFT or REVISION_REQUESTED status."
        );
      }
    }

    if (isEditor && !isOwner) {
      ensureSectionScope(user, existing.categoryId);
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (payload.coAuthorIds !== undefined) {
        await tx.articleCoAuthor.deleteMany({ where: { articleId } });
        if (payload.coAuthorIds.length > 0) {
          await tx.articleCoAuthor.createMany({
            data: payload.coAuthorIds.map((uid: string, idx: number) => ({
              articleId,
              userId: uid,
              sortOrder: idx,
            })),
          });
        }
      }

      if (payload.tagIds !== undefined) {
        await tx.articleTag.deleteMany({ where: { articleId } });
        if (payload.tagIds.length > 0) {
          await tx.articleTag.createMany({
            data: payload.tagIds.map((tid: string) => ({ articleId, tagId: tid })),
          });
        }
      }

      if (payload.translations) {
        for (const t of payload.translations) {
          const cleanHtml = sanitizeRichHtml(t.bodyHtml);
          await tx.articleTranslation.upsert({
            where: { articleId_locale: { articleId, locale: t.locale } },
            create: {
              articleId,
              locale: t.locale,
              headline: t.headline.trim(),
              standfirst: t.standfirst.trim(),
              bodyHtml: cleanHtml,
              sourcesNotes: t.sourcesNotes ?? null,
              intervieweeNotes: t.intervieweeNotes ?? null,
              seoTitle: t.seoTitle ?? t.headline.trim().slice(0, 160),
              seoDescription: t.seoDescription ?? t.standfirst.trim().slice(0, 320),
              readingTimeMinutes: estimateReadingTime(cleanHtml),
            },
            update: {
              headline: t.headline.trim(),
              standfirst: t.standfirst.trim(),
              bodyHtml: cleanHtml,
              sourcesNotes: t.sourcesNotes ?? null,
              intervieweeNotes: t.intervieweeNotes ?? null,
              seoTitle: t.seoTitle ?? t.headline.trim().slice(0, 160),
              seoDescription: t.seoDescription ?? t.standfirst.trim().slice(0, 320),
              readingTimeMinutes: estimateReadingTime(cleanHtml),
            },
          });
        }
      }

      return tx.article.update({
        where: { id: articleId },
        data: {
          ...(payload.categoryId !== undefined ? { categoryId: payload.categoryId } : {}),
          ...(payload.subcategoryId !== undefined ? { subcategoryId: payload.subcategoryId } : {}),
          ...(payload.heroMediaId !== undefined ? { heroMediaId: payload.heroMediaId } : {}),
          ...(payload.isSensitive !== undefined ? { isSensitive: payload.isSensitive } : {}),
          ...(payload.isPhotoStory !== undefined ? { isPhotoStory: payload.isPhotoStory } : {}),
          ...(payload.originalityConfirmed !== undefined
            ? { originalityConfirmed: payload.originalityConfirmed }
            : {}),
          ...(payload.commentsEnabled !== undefined
            ? { commentsEnabled: payload.commentsEnabled }
            : {}),
          ...(payload.preModerateComments !== undefined
            ? { preModerateComments: payload.preModerateComments }
            : {}),
          ...(payload.embedUrl !== undefined ? { embedUrl: payload.embedUrl } : {}),
          ...(payload.suggestedPublishAt !== undefined
            ? {
                suggestedPublishAt: payload.suggestedPublishAt
                  ? new Date(payload.suggestedPublishAt)
                  : null,
              }
            : {}),
        },
        include: {
          translations: true,
          category: true,
          tags: { include: { tag: true } },
        },
      });
    });

    await auditLog({
      actorId: user.userId,
      action: "ARTICLE_UPDATED",
      objectType: "Article",
      objectId: articleId,
      ipAddress,
    });

    return updated;
  },

  submitForReview: async (articleId: string, user: IRequestUser, ipAddress?: string) => {
    const article = await prisma.article.findUnique({
      where: { id: articleId },
      include: { translations: true },
    });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");
    if (article.primaryAuthorId !== user.userId) {
      throw new AppError(status.FORBIDDEN, "Only the primary author can submit this draft.");
    }
    if (
      article.status !== ArticleStatus.DRAFT &&
      article.status !== ArticleStatus.REVISION_REQUESTED
    ) {
      throw new AppError(
        status.BAD_REQUEST,
        "Only DRAFT or REVISION_REQUESTED articles can be submitted."
      );
    }
    if (!article.originalityConfirmed) {
      throw new AppError(
        status.BAD_REQUEST,
        "You must confirm originality and media rights before submitting."
      );
    }
    if (article.translations.length === 0) {
      throw new AppError(status.BAD_REQUEST, "Article must have at least one translation.");
    }

    const updated = await prisma.article.update({
      where: { id: articleId },
      data: { status: ArticleStatus.SUBMITTED },
    });

    for (const t of article.translations) {
      await createVersionSnapshot(articleId, t.locale, user.userId, t, "Submitted for editorial review");
    }

    await auditLog({
      actorId: user.userId,
      action: "ARTICLE_SUBMITTED",
      objectType: "Article",
      objectId: articleId,
      ipAddress,
    });

    return updated;
  },

  getMyArticles: async (userId: string) => {
    const [articles, statusCounts] = await Promise.all([
      prisma.article.findMany({
        where: { primaryAuthorId: userId },
        orderBy: { updatedAt: "desc" },
        include: {
          translations: { select: { locale: true, headline: true, readingTimeMinutes: true } },
          category: { select: { id: true, slug: true, nameEn: true, nameRu: true } },
          _count: { select: { comments: true, bookmarks: true } },
        },
      }),
      prisma.article.groupBy({
        by: ["status"],
        where: { primaryAuthorId: userId },
        _count: { status: true },
      }),
    ]);

    return { articles, statusCounts };
  },

  getEditorialQueue: async (
    user: IRequestUser,
    filters: { status?: ArticleStatus; categoryId?: string; search?: string; page?: number; limit?: number }
  ) => {
    const page = filters.page || 1;
    const limit = Math.min(filters.limit || 20, 50);
    const skip = (page - 1) * limit;

    const isGlobal =
      user.roles.includes(RoleName.MANAGING_EDITOR) ||
      user.roles.includes(RoleName.EDITOR_IN_CHIEF) ||
      user.roles.includes(RoleName.ADMIN) ||
      user.roles.includes(RoleName.COPY_EDITOR);

    const where: any = {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(!isGlobal && user.scopedCategoryIds.length > 0
        ? { categoryId: { in: user.scopedCategoryIds } }
        : {}),
      ...(filters.search
        ? {
            translations: {
              some: {
                headline: { contains: filters.search, mode: "insensitive" },
              },
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.article.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: "desc" },
        include: {
          translations: { select: { locale: true, headline: true, standfirst: true } },
          category: { select: { id: true, slug: true, nameEn: true, nameRu: true } },
          primaryAuthor: { select: { id: true, displayName: true, email: true } },
          assignedEditor: { select: { id: true, displayName: true } },
        },
      }),
      prisma.article.count({ where }),
    ]);

    return {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  },

  getPreview: async (articleId: string, user: IRequestUser) => {
    const article = await prisma.article.findUnique({
      where: { id: articleId },
      include: {
        translations: true,
        category: true,
        subcategory: true,
        primaryAuthor: {
          select: { id: true, displayName: true, isVerifiedContributor: true, profile: true },
        },
        coAuthors: {
          include: { user: { select: { id: true, displayName: true } } },
        },
        heroMedia: true,
        tags: { include: { tag: true } },
      },
    });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");

    const isOwner = article.primaryAuthorId === user.userId;
    const isEditor =
      user.permissions.includes("article:review") ||
      user.permissions.includes("article:publish");

    if (!isOwner && !isEditor) {
      throw new AppError(status.FORBIDDEN, "Not authorized to preview this article.");
    }

    return article;
  },

  assignEditor: async (
    articleId: string,
    assignedEditorId: string | null,
    user: IRequestUser,
    ipAddress?: string
  ) => {
    const article = await prisma.article.findUnique({ where: { id: articleId } });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");
    ensureSectionScope(user, article.categoryId);

    const updated = await prisma.article.update({
      where: { id: articleId },
      data: { assignedEditorId },
    });

    await auditLog({
      actorId: user.userId,
      action: "ARTICLE_ASSIGNED",
      objectType: "Article",
      objectId: articleId,
      metadata: { assignedEditorId },
      ipAddress,
    });

    return updated;
  },

  addInternalNote: async (articleId: string, user: IRequestUser, note: string) => {
    const article = await prisma.article.findUnique({ where: { id: articleId } });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");

    return prisma.articleInternalNote.create({
      data: { articleId, authorId: user.userId, note },
      include: { author: { select: { id: true, displayName: true } } },
    });
  },

  getInternalNotes: async (articleId: string) => {
    return prisma.articleInternalNote.findMany({
      where: { articleId },
      orderBy: { createdAt: "desc" },
      include: { author: { select: { id: true, displayName: true } } },
    });
  },

  reviewArticle: async (
    articleId: string,
    user: IRequestUser,
    decision: "IN_REVIEW" | "REVISION_REQUESTED" | "REJECTED",
    feedbackNote?: string,
    ipAddress?: string
  ) => {
    const article = await prisma.article.findUnique({ where: { id: articleId } });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");
    ensureSectionScope(user, article.categoryId);

    const updated = await prisma.article.update({
      where: { id: articleId },
      data: { status: decision as ArticleStatus },
    });

    if (feedbackNote) {
      await prisma.articleInternalNote.create({
        data: { articleId, authorId: user.userId, note: `[${decision}] ${feedbackNote}` },
      });
    }

    if (decision === "REVISION_REQUESTED" || decision === "REJECTED") {
      await prisma.notification.create({
        data: {
          userId: article.primaryAuthorId,
          type: NotificationType.EDITORIAL_FEEDBACK,
          message:
            decision === "REVISION_REQUESTED"
              ? `Revision requested on your article: ${feedbackNote || "Check editor notes."}`
              : `Your article submission was not approved: ${feedbackNote || ""}`,
          referenceUrl: `/newsroom/articles/${articleId}`,
        },
      });
    }

    await auditLog({
      actorId: user.userId,
      action: `ARTICLE_${decision}`,
      objectType: "Article",
      objectId: articleId,
      reason: feedbackNote,
      ipAddress,
    });

    return updated;
  },

  approveArticle: async (articleId: string, user: IRequestUser, ipAddress?: string) => {
    const article = await prisma.article.findUnique({ where: { id: articleId } });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");
    ensureSectionScope(user, article.categoryId);

    if (article.isSensitive && !user.permissions.includes("article:approve_sensitive")) {
      throw new AppError(
        status.FORBIDDEN,
        "Sensitive stories require Editor-in-Chief approval."
      );
    }

    const updated = await prisma.article.update({
      where: { id: articleId },
      data: { status: ArticleStatus.APPROVED },
    });

    await prisma.notification.create({
      data: {
        userId: article.primaryAuthorId,
        type: NotificationType.ARTICLE_STATUS,
        message: "Your article has been approved by the editorial team.",
        referenceUrl: `/newsroom/articles/${articleId}`,
      },
    });

    await auditLog({
      actorId: user.userId,
      action: "ARTICLE_APPROVED",
      objectType: "Article",
      objectId: articleId,
      ipAddress,
    });

    return updated;
  },

  scheduleArticle: async (
    articleId: string,
    user: IRequestUser,
    scheduledAt: string,
    scheduledUnpublishAt?: string | null,
    ipAddress?: string
  ) => {
    const article = await prisma.article.findUnique({ where: { id: articleId } });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");
    ensureSectionScope(user, article.categoryId);

    if (article.isSensitive && !user.permissions.includes("article:approve_sensitive")) {
      throw new AppError(status.FORBIDDEN, "Sensitive stories require senior approval.");
    }

    const updated = await prisma.article.update({
      where: { id: articleId },
      data: {
        status: ArticleStatus.SCHEDULED,
        scheduledAt: new Date(scheduledAt),
        scheduledUnpublishAt: scheduledUnpublishAt ? new Date(scheduledUnpublishAt) : null,
      },
    });

    await auditLog({
      actorId: user.userId,
      action: "ARTICLE_SCHEDULED",
      objectType: "Article",
      objectId: articleId,
      metadata: { scheduledAt, scheduledUnpublishAt: scheduledUnpublishAt ?? null },
      ipAddress,
    });

    return updated;
  },

  publishArticle: async (articleId: string, user: IRequestUser, ipAddress?: string) => {
    const article = await prisma.article.findUnique({
      where: { id: articleId },
      include: { translations: true },
    });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");
    ensureSectionScope(user, article.categoryId);

    if (article.isSensitive && !user.permissions.includes("article:approve_sensitive")) {
      throw new AppError(status.FORBIDDEN, "Sensitive stories require senior approval.");
    }

    const updated = await prisma.article.update({
      where: { id: articleId },
      data: {
        status: ArticleStatus.PUBLISHED,
        publishedAt: article.publishedAt ?? new Date(),
      },
    });

    for (const t of article.translations) {
      await createVersionSnapshot(articleId, t.locale, user.userId, t, "Published");
    }

    await prisma.notification.create({
      data: {
        userId: article.primaryAuthorId,
        type: NotificationType.ARTICLE_STATUS,
        message: "Your article is now published on STNN reports.",
        referenceUrl: `/articles/${article.slug}`,
      },
    });

    await auditLog({
      actorId: user.userId,
      action: "ARTICLE_PUBLISHED",
      objectType: "Article",
      objectId: articleId,
      ipAddress,
    });
    appCache.invalidatePrefix("homepage:");
    appCache.invalidatePrefix("categories:");
    appCache.invalidatePrefix("article:public:");
    appCache.invalidatePrefix("article:list:");
    sseHub.emitGlobal("homepage_updated", { articleId });

    return updated;
  },

  unpublishOrArchive: async (
    articleId: string,
    targetStatus: "DRAFT" | "ARCHIVED",
    user: IRequestUser,
    ipAddress?: string
  ) => {
    const article = await prisma.article.findUnique({ where: { id: articleId } });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");
    ensureSectionScope(user, article.categoryId);

    const updated = await prisma.article.update({
      where: { id: articleId },
      data: { status: targetStatus as ArticleStatus },
    });

    await auditLog({
      actorId: user.userId,
      action: `ARTICLE_${targetStatus === "ARCHIVED" ? "ARCHIVED" : "UNPUBLISHED"}`,
      objectType: "Article",
      objectId: articleId,
      ipAddress,
    });
    appCache.invalidatePrefix("homepage:");
    appCache.invalidatePrefix("categories:");
    appCache.invalidatePrefix("article:public:");
    appCache.invalidatePrefix("article:list:");
    sseHub.emitGlobal("homepage_updated", { articleId });

    return updated;
  },

  deleteArticle: async (articleId: string, user: IRequestUser, ipAddress?: string) => {
    const article = await prisma.article.findUnique({ where: { id: articleId } });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");

    const isOwner = article.primaryAuthorId === user.userId;
    const isAdmin =
      user.roles.includes(RoleName.ADMIN) || user.roles.includes(RoleName.EDITOR_IN_CHIEF);

    if (!isOwner && !isAdmin) {
      throw new AppError(status.FORBIDDEN, "Not authorized to delete this article.");
    }

    if (
      !isAdmin &&
      article.status !== ArticleStatus.DRAFT &&
      article.status !== ArticleStatus.REVISION_REQUESTED &&
      article.status !== ArticleStatus.REJECTED &&
      article.status !== ArticleStatus.SUBMITTED
    ) {
      throw new AppError(
        status.BAD_REQUEST,
        "Published or scheduled articles cannot be deleted by contributors."
      );
    }

    await prisma.article.delete({ where: { id: articleId } });

    await auditLog({
      actorId: user.userId,
      action: "ARTICLE_DELETED",
      objectType: "Article",
      objectId: articleId,
      ipAddress,
    });

    return { deleted: true };
  },

  publishCorrection: async (
    articleId: string,
    user: IRequestUser,
    payload: any,
    ipAddress?: string
  ) => {
    const article = await prisma.article.findUnique({
      where: { id: articleId },
      include: { translations: true },
    });
    if (!article) throw new AppError(status.NOT_FOUND, "Article not found.");
    ensureSectionScope(user, article.categoryId);

    const existingTrans = article.translations.find((t) => t.locale === payload.locale);
    if (!existingTrans) {
      throw new AppError(status.NOT_FOUND, `Translation for ${payload.locale} not found.`);
    }

    const nextBody = payload.bodyHtml ? sanitizeRichHtml(payload.bodyHtml) : existingTrans.bodyHtml;
    const nextHeadline = payload.headline ? payload.headline.trim() : existingTrans.headline;
    const nextStandfirst = payload.standfirst ? payload.standfirst.trim() : existingTrans.standfirst;

    const updatedTranslation = await prisma.articleTranslation.update({
      where: { id: existingTrans.id },
      data: {
        headline: nextHeadline,
        standfirst: nextStandfirst,
        bodyHtml: nextBody,
        readingTimeMinutes: estimateReadingTime(nextBody),
      },
    });

    if (payload.newSlug && payload.newSlug !== article.slug) {
      await prisma.articleRedirect.create({
        data: { oldSlug: article.slug, articleId },
      });
      await prisma.article.update({
        where: { id: articleId },
        data: { slug: payload.newSlug },
      });
    }

    const version = await createVersionSnapshot(
      articleId,
      payload.locale,
      user.userId,
      updatedTranslation,
      payload.changeNote,
      payload.isMaterialCorrection,
      payload.publicCorrectionNote
    );

    await auditLog({
      actorId: user.userId,
      action: "ARTICLE_CORRECTED",
      objectType: "Article",
      objectId: articleId,
      reason: payload.changeNote,
      ipAddress,
    });

    return { translation: updatedTranslation, version };
  },

  getVersions: async (articleId: string) => {
    return prisma.articleVersion.findMany({
      where: { articleId },
      orderBy: [{ locale: "asc" }, { versionNumber: "desc" }],
      include: { editor: { select: { id: true, displayName: true } } },
    });
  },

  searchPublic: async (query: {
    q?: string;
    categorySlug?: string;
    tagSlug?: string;
    locale?: Locale;
    dateFrom?: string;
    dateTo?: string;
    isPhotoStory?: string;
    sort?: string;
    page?: number;
    limit?: number;
  }) => {
    const page = query.page || 1;
    const limit = Math.min(query.limit || 12, 50);
    const skip = (page - 1) * limit;
    const cacheKey = `article:list:${JSON.stringify({ ...query, page, limit })}`;
    const cached = appCache.get<any>(cacheKey);
    if (cached) return cached;

    const where: any = {
      status: ArticleStatus.PUBLISHED,
      ...(query.isPhotoStory === "true" ? { isPhotoStory: true } : {}),
      ...(query.categorySlug
        ? {
            OR: [
              { category: { slug: query.categorySlug } },
              { subcategory: { slug: query.categorySlug } },
            ],
          }
        : {}),
      ...(query.tagSlug ? { tags: { some: { tag: { slug: query.tagSlug } } } } : {}),
      ...(query.locale ? { translations: { some: { locale: query.locale } } } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            publishedAt: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
      ...(query.q
        ? {
            OR: [
              {
                translations: {
                  some: {
                    OR: [
                      { headline: { contains: query.q, mode: "insensitive" } },
                      { standfirst: { contains: query.q, mode: "insensitive" } },
                      { bodyHtml: { contains: query.q, mode: "insensitive" } },
                    ],
                  },
                },
              },
              { primaryAuthor: { displayName: { contains: query.q, mode: "insensitive" } } },
              { category: { nameEn: { contains: query.q, mode: "insensitive" } } },
              { category: { nameRu: { contains: query.q, mode: "insensitive" } } },
              { tags: { some: { tag: { nameEn: { contains: query.q, mode: "insensitive" } } } } },
            ],
          }
        : {}),
    };

    const orderBy =
      query.sort === "most_read" ? { viewCount: "desc" as const } : { publishedAt: "desc" as const };

    const [items, total] = await Promise.all([
      prisma.article.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          translations: {
            select: {
              locale: true,
              headline: true,
              standfirst: true,
              readingTimeMinutes: true,
            },
          },
          category: { select: { id: true, slug: true, nameEn: true, nameRu: true } },
          primaryAuthor: {
            select: { id: true, displayName: true, isVerifiedContributor: true },
          },
          heroMedia: {
            select: { url: true, altTextEn: true, altTextRu: true, creatorName: true },
          },
        },
      }),
      prisma.article.count({ where }),
    ]);

    const result = {
      items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
    appCache.set(cacheKey, result, 60);
    return result;
  },

  getPublicBySlug: async (
    slug: string,
    viewer?: { userId?: string; ip?: string; headers?: IncomingHttpHeaders }
  ) => {
    const cacheKey = `article:public:${slug}`;
    const cached = appCache.get<any>(cacheKey);
    if (cached) {
      if (cached.article?.id) {
        void recordUniqueArticleView(cached.article.id, viewer).catch(() => {});
        if (viewer?.userId) {
          const [userReaction, userBookmark] = await Promise.all([
            prisma.reaction.findFirst({
              where: {
                userId: viewer.userId,
                targetType: TargetType.ARTICLE,
                targetId: cached.article.id,
              },
              select: { reactionType: true },
            }),
            prisma.bookmark.findUnique({
              where: { userId_articleId: { userId: viewer.userId, articleId: cached.article.id } },
              select: { id: true },
            }),
          ]);
          return {
            ...cached,
            viewerState: {
              liked: Boolean(userReaction),
              bookmarked: Boolean(userBookmark),
            },
          };
        }
      }
      return cached;
    }

    let article = await prisma.article.findFirst({
      where: { slug, status: ArticleStatus.PUBLISHED },
      include: {
        translations: true,
        category: { select: { id: true, slug: true, nameEn: true, nameRu: true } },
        subcategory: { select: { id: true, slug: true, nameEn: true, nameRu: true } },
        primaryAuthor: {
          select: {
            id: true,
            displayName: true,
            isVerifiedContributor: true,
            profile: true,
          },
        },
        coAuthors: {
          orderBy: { sortOrder: "asc" },
          include: {
            user: {
              select: { id: true, displayName: true, isVerifiedContributor: true },
            },
          },
        },
        heroMedia: true,
        tags: { include: { tag: true } },
        versions: {
          where: { isMaterialCorrection: true },
          orderBy: { createdAt: "desc" },
          select: {
            locale: true,
            publicCorrectionNote: true,
            createdAt: true,
          },
        },
      },
    });

    let redirectedFromSlug: string | null = null;
    if (!article) {
      const redirect = await prisma.articleRedirect.findUnique({ where: { oldSlug: slug } });
      if (redirect) {
        const target = await prisma.article.findFirst({
          where: { id: redirect.articleId, status: ArticleStatus.PUBLISHED },
        });
        if (target) {
          redirectedFromSlug = slug;
          return { redirectToSlug: target.slug, redirectedFromSlug };
        }
      }
      throw new AppError(status.NOT_FOUND, "Published article not found.");
    }

    const [, visibleCommentCount, reactionCount, relatedStories, moreFromEightAm] =
      await Promise.all([
        recordUniqueArticleView(article.id, viewer),
        prisma.comment.count({
          where: { articleId: article.id, status: CommentStatus.VISIBLE },
        }),
        prisma.reaction.count({
          where: { targetType: TargetType.ARTICLE, targetId: article.id },
        }),
        prisma.article.findMany({
          where: {
            status: ArticleStatus.PUBLISHED,
            categoryId: article.categoryId,
            id: { not: article.id },
          },
          orderBy: { publishedAt: "desc" },
          take: 3,
          include: {
            translations: {
              select: { locale: true, headline: true, standfirst: true, readingTimeMinutes: true },
            },
            heroMedia: { select: { url: true, altTextEn: true, altTextRu: true } },
            primaryAuthor: { select: { id: true, displayName: true } },
          },
        }),
        prisma.article.findMany({
          where: {
            status: ArticleStatus.PUBLISHED,
            id: { not: article.id },
          },
          orderBy: { publishedAt: "desc" },
          take: 5,
          include: {
            translations: {
              select: { locale: true, headline: true, standfirst: true, readingTimeMinutes: true },
            },
            category: { select: { id: true, slug: true, nameEn: true, nameRu: true } },
            heroMedia: { select: { url: true, altTextEn: true, altTextRu: true } },
            primaryAuthor: { select: { id: true, displayName: true } },
          },
        }),
      ]);

    const result = {
      article,
      visibleCommentCount,
      reactionCount,
      relatedStories,
      moreFromEightAm,
    };
    appCache.set(cacheKey, result, 60);

    if (viewer?.userId) {
      const [userReaction, userBookmark] = await Promise.all([
        prisma.reaction.findFirst({
          where: { userId: viewer.userId, targetType: TargetType.ARTICLE, targetId: article.id },
          select: { reactionType: true },
        }),
        prisma.bookmark.findUnique({
          where: { userId_articleId: { userId: viewer.userId, articleId: article.id } },
          select: { id: true },
        }),
      ]);
      return {
        ...result,
        viewerState: {
          liked: Boolean(userReaction),
          bookmarked: Boolean(userBookmark),
        },
      };
    }

    return result;
  },

  getPublicAuthorPortfolio: async (userId: string) => {
    const author = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        displayName: true,
        isVerifiedContributor: true,
        profile: true,
      },
    });
    if (!author) throw new AppError(status.NOT_FOUND, "Author not found.");

    const articles = await prisma.article.findMany({
      where: {
        status: ArticleStatus.PUBLISHED,
        OR: [
          { primaryAuthorId: userId },
          { coAuthors: { some: { userId } } },
        ],
      },
      orderBy: { publishedAt: "desc" },
      include: {
        translations: {
          select: { locale: true, headline: true, standfirst: true, readingTimeMinutes: true },
        },
        category: { select: { id: true, slug: true, nameEn: true, nameRu: true } },
        heroMedia: { select: { url: true, altTextEn: true, altTextRu: true } },
      },
    });

    return { author, articles };
  },

  listEditorialStaff: async () => {
    return prisma.user.findMany({
      where: {
        status: "ACTIVE",
        userRoles: {
          some: {
            role: {
              name: {
                in: [
                  RoleName.COPY_EDITOR,
                  RoleName.SECTION_EDITOR,
                  RoleName.MANAGING_EDITOR,
                  RoleName.EDITOR_IN_CHIEF,
                  RoleName.ADMIN,
                ],
              },
            },
          },
        },
      },
      orderBy: { displayName: "asc" },
      select: {
        id: true,
        displayName: true,
        email: true,
        userRoles: { include: { role: { select: { name: true } } } },
      },
    });
  },

  listContributors: async () => {
    return prisma.user.findMany({
      where: {
        status: "ACTIVE",
        userRoles: {
          some: {
            role: {
              name: {
                in: [
                  RoleName.CONTRIBUTOR,
                  RoleName.COPY_EDITOR,
                  RoleName.SECTION_EDITOR,
                  RoleName.MANAGING_EDITOR,
                  RoleName.EDITOR_IN_CHIEF,
                  RoleName.ADMIN,
                ],
              },
            },
          },
        },
      },
      orderBy: { displayName: "asc" },
      select: { id: true, displayName: true, isVerifiedContributor: true },
    });
  },
};
