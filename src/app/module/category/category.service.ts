import status from "http-status";
import { ArticleStatus } from "../../../generated/prisma";
import AppError from "../../errorHelpers/AppError";
import { prisma } from "../../lib/prisma";
import { auditLog } from "../../utils/audit";
import { appCache } from "../../utils/cache";

export const categoryService = {
  listPublic: async (includeEmpty = false) => {
    const cacheKey = `categories:public:${includeEmpty}`;
    const cached = appCache.get<any>(cacheKey);
    if (cached) return cached;

    const categories = await prisma.category.findMany({
      where: {
        isActive: true,
        parentId: null,
        ...(includeEmpty
          ? {}
          : {
              articles: { some: { status: ArticleStatus.PUBLISHED } },
            }),
      },
      orderBy: { displayOrder: "asc" },
      include: {
        children: {
          where: { isActive: true },
          orderBy: { displayOrder: "asc" },
        },
        _count: {
          select: {
            articles: { where: { status: ArticleStatus.PUBLISHED } },
          },
        },
      },
    });
    appCache.set(cacheKey, categories, 120);
    return categories;
  },

  listAllAdmin: async () => {
    return prisma.category.findMany({
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      include: {
        children: { orderBy: { displayOrder: "asc" } },
        _count: { select: { articles: true } },
      },
    });
  },

  getBySlugPublic: async (slug: string, page = 1, limit = 12) => {
    const category = await prisma.category.findFirst({
      where: { slug, isActive: true },
      include: {
        children: { where: { isActive: true }, orderBy: { displayOrder: "asc" } },
      },
    });

    if (!category) {
      throw new AppError(status.NOT_FOUND, "Category not found.");
    }

    const skip = (page - 1) * limit;
    const where = {
      status: ArticleStatus.PUBLISHED,
      OR: [{ categoryId: category.id }, { subcategoryId: category.id }],
    };

    const [articles, total] = await Promise.all([
      prisma.article.findMany({
        where,
        skip,
        take: limit,
        orderBy: { publishedAt: "desc" },
        include: {
          translations: true,
          primaryAuthor: {
            select: { id: true, displayName: true, isVerifiedContributor: true },
          },
          heroMedia: {
            select: { url: true, altTextEn: true, altTextRu: true, creatorName: true },
          },
          category: { select: { id: true, slug: true, nameEn: true, nameRu: true } },
        },
      }),
      prisma.article.count({ where }),
    ]);

    return {
      category,
      featured: page === 1 ? articles[0] ?? null : null,
      articles,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  },

  create: async (payload: any, actorId: string, ipAddress?: string) => {
    const created = await prisma.category.create({ data: payload });
    appCache.invalidatePrefix("categories:");
    await auditLog({
      actorId,
      action: "CATEGORY_CREATED",
      objectType: "Category",
      objectId: created.id,
      ipAddress,
    });
    return created;
  },

  update: async (id: string, payload: any, actorId: string, ipAddress?: string) => {
    const updated = await prisma.category.update({
      where: { id },
      data: payload,
    });
    appCache.invalidatePrefix("categories:");
    await auditLog({
      actorId,
      action: "CATEGORY_UPDATED",
      objectType: "Category",
      objectId: id,
      ipAddress,
    });
    return updated;
  },

  reorder: async (items: { id: string; displayOrder: number }[], actorId: string) => {
    await prisma.$transaction(
      items.map((item) =>
        prisma.category.update({
          where: { id: item.id },
          data: { displayOrder: item.displayOrder },
        })
      )
    );
    await auditLog({
      actorId,
      action: "CATEGORIES_REORDERED",
      objectType: "Category",
    });
    return { reordered: true };
  },

  deactivate: async (id: string, actorId: string, ipAddress?: string) => {
    const updated = await prisma.category.update({
      where: { id },
      data: { isActive: false },
    });
    await auditLog({
      actorId,
      action: "CATEGORY_DEACTIVATED",
      objectType: "Category",
      objectId: id,
      ipAddress,
    });
    return updated;
  },
};
