import { ArticleStatus, HomepageModuleType } from "../../../generated/prisma";
import { prisma } from "../../lib/prisma";
import { auditLog } from "../../utils/audit";

const publicArticleInclude = {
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
};

export const homepageService = {
  getPublicHomepage: async (latestPage = 1, latestLimit = 10) => {
    const curatedItems = await prisma.homepageModuleItem.findMany({
      where: {
        isActive: true,
        article: { status: ArticleStatus.PUBLISHED },
      },
      orderBy: { sortOrder: "asc" },
      include: {
        article: { include: publicArticleInclude },
        category: { select: { id: true, slug: true, nameEn: true, nameRu: true } },
      },
    });

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [mostRead, latestNews, totalLatest] = await Promise.all([
      prisma.article.findMany({
        where: {
          status: ArticleStatus.PUBLISHED,
          publishedAt: { gte: sevenDaysAgo },
        },
        orderBy: { viewCount: "desc" },
        take: 6,
        include: publicArticleInclude,
      }),
      prisma.article.findMany({
        where: { status: ArticleStatus.PUBLISHED },
        orderBy: { publishedAt: "desc" },
        skip: (latestPage - 1) * latestLimit,
        take: latestLimit,
        include: publicArticleInclude,
      }),
      prisma.article.count({ where: { status: ArticleStatus.PUBLISHED } }),
    ]);

    const byType = (type: HomepageModuleType) =>
      curatedItems.filter((i) => i.moduleType === type).map((i) => i.article);

    const sectionItems = curatedItems.filter(
      (i) => i.moduleType === HomepageModuleType.SECTION_FEATURE
    );

    return {
      breakingNews: byType(HomepageModuleType.BREAKING_NEWS)[0] ?? null,
      leadStory: byType(HomepageModuleType.LEAD_STORY)[0] ?? latestNews[0] ?? null,
      topStories: byType(HomepageModuleType.TOP_STORY),
      editorsPicks: byType(HomepageModuleType.EDITORS_PICK),
      photoStories: byType(HomepageModuleType.PHOTO_STORY),
      sectionModules: sectionItems,
      mostRead: {
        period: "7d",
        items: mostRead,
      },
      latestNews: {
        items: latestNews,
        meta: {
          page: latestPage,
          limit: latestLimit,
          total: totalLatest,
          totalPages: Math.ceil(totalLatest / latestLimit),
        },
      },
    };
  },

  setModuleItems: async (
    moduleType: HomepageModuleType,
    articleIds: string[],
    categoryId: string | null | undefined,
    actorId: string,
    ipAddress?: string
  ) => {
    await prisma.$transaction(async (tx) => {
      await tx.homepageModuleItem.deleteMany({
        where: {
          moduleType,
          ...(categoryId ? { categoryId } : {}),
        },
      });

      if (articleIds.length > 0) {
        await tx.homepageModuleItem.createMany({
          data: articleIds.map((articleId, idx) => ({
            moduleType,
            articleId,
            categoryId: categoryId ?? null,
            sortOrder: idx,
            isActive: true,
          })),
        });
      }
    });

    await auditLog({
      actorId,
      action: "HOMEPAGE_MODULE_UPDATED",
      objectType: "HomepageModuleItem",
      metadata: { moduleType, categoryId: categoryId ?? null, articleIds },
      ipAddress,
    });

    return { updated: true };
  },

  toggleBreakingNews: async (
    isActive: boolean,
    articleId: string | undefined,
    actorId: string,
    ipAddress?: string
  ) => {
    await prisma.homepageModuleItem.deleteMany({
      where: { moduleType: HomepageModuleType.BREAKING_NEWS },
    });

    if (isActive && articleId) {
      await prisma.homepageModuleItem.create({
        data: {
          moduleType: HomepageModuleType.BREAKING_NEWS,
          articleId,
          sortOrder: 0,
          isActive: true,
        },
      });
    }

    await auditLog({
      actorId,
      action: isActive ? "BREAKING_NEWS_ACTIVATED" : "BREAKING_NEWS_DEACTIVATED",
      objectType: "HomepageModuleItem",
      objectId: articleId ?? null,
      ipAddress,
    });

    return { isActive, articleId: isActive ? articleId : null };
  },

  removeModuleItem: async (id: string, actorId: string) => {
    await prisma.homepageModuleItem.delete({ where: { id } });
    await auditLog({
      actorId,
      action: "HOMEPAGE_ITEM_REMOVED",
      objectType: "HomepageModuleItem",
      objectId: id,
    });
    return { removed: true };
  },
};
