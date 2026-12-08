import cron from "node-cron";
import { ArticleStatus } from "../../generated/prisma";
import { prisma } from "../lib/prisma";
import { auditLog } from "./audit";

export const startEditorialScheduler = () => {
  cron.schedule("* * * * *", async () => {
    const now = new Date();
    try {
      const toPublish = await prisma.article.findMany({
        where: {
          status: ArticleStatus.SCHEDULED,
          scheduledAt: { lte: now },
        },
        select: { id: true },
      });

      for (const art of toPublish) {
        await prisma.article.update({
          where: { id: art.id },
          data: { status: ArticleStatus.PUBLISHED, publishedAt: now },
        });
        await auditLog({
          action: "ARTICLE_AUTO_PUBLISHED",
          objectType: "Article",
          objectId: art.id,
        });
      }

      const toUnpublish = await prisma.article.findMany({
        where: {
          status: ArticleStatus.PUBLISHED,
          scheduledUnpublishAt: { lte: now },
        },
        select: { id: true },
      });

      for (const art of toUnpublish) {
        await prisma.article.update({
          where: { id: art.id },
          data: { status: ArticleStatus.ARCHIVED },
        });
        await auditLog({
          action: "ARTICLE_AUTO_UNPUBLISHED",
          objectType: "Article",
          objectId: art.id,
        });
      }
    } catch (err) {
      console.error("Editorial scheduler error:", err);
    }
  });
};
