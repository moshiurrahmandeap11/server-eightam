import { Request, Response, Router } from "express";
import status from "http-status";
import { z } from "zod";
import {
  CommentStatus,
  NotificationType,
  ReportReason,
  ReportStatus,
  TargetType,
  UserStatus,
} from "../../../generated/prisma";
import { prisma } from "../../lib/prisma";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import AppError from "../../errorHelpers/AppError";
import { auditLog } from "../../utils/audit";
import { sseHub } from "../../utils/sse";

const router = Router();

const createReportSchema = z.object({
  body: z.object({
    targetType: z.nativeEnum(TargetType),
    targetId: z.string().uuid(),
    reason: z.nativeEnum(ReportReason),
    details: z.string().max(1000).optional(),
  }),
});

const resolveReportSchema = z.object({
  body: z.object({
    status: z.enum(["RESOLVED", "ESCALATED", "DISMISSED"]),
    resolutionNote: z.string().max(1000).optional(),
    commentAction: z.enum(["HIDE", "REMOVE", "RESTORE"]).optional(),
    warnUserId: z.string().uuid().optional(),
    suspendUserId: z.string().uuid().optional(),
    suspendDays: z.number().int().min(1).max(365).optional(),
    permanentSuspend: z.boolean().optional(),
  }),
});

const appealSchema = z.object({
  body: z.object({
    appealNote: z.string().min(5).max(1000),
  }),
});

router.post(
  "/",
  checkAuth({ requiredPermissions: ["comment:report"] }),
  validateRequest(createReportSchema),
  catchAsync(async (req: Request, res: Response) => {
    const report = await prisma.report.create({
      data: {
        reporterId: req.user!.userId,
        targetType: req.body.targetType,
        targetId: req.body.targetId,
        reason: req.body.reason,
        details: req.body.details ?? null,
      },
    });

    sendResponse(res, {
      httpStatusCode: status.CREATED,
      success: true,
      message: "Report submitted for moderation review.",
      data: report,
    });
  })
);

router.get(
  "/",
  checkAuth({ requiredPermissions: ["comment:moderate"] }),
  catchAsync(async (req: Request, res: Response) => {
    const reportStatus = req.query.status as ReportStatus | undefined;
    const reports = await prisma.report.findMany({
      where: reportStatus ? { status: reportStatus } : {},
      orderBy: { createdAt: "desc" },
      include: {
        reporter: { select: { id: true, displayName: true } },
        assignedModerator: { select: { id: true, displayName: true } },
      },
    });

    const commentIds = reports
      .filter((r) => r.targetType === TargetType.COMMENT)
      .map((r) => r.targetId);

    const comments =
      commentIds.length > 0
        ? await prisma.comment.findMany({
            where: { id: { in: commentIds } },
            select: {
              id: true,
              body: true,
              status: true,
              articleId: true,
              guestName: true,
              createdAt: true,
              user: {
                select: {
                  id: true,
                  displayName: true,
                  email: true,
                  status: true,
                  warningCount: true,
                },
              },
              article: { select: { slug: true } },
            },
          })
        : [];

    const commentMap = new Map(comments.map((c) => [c.id, c]));
    const enriched = reports.map((r) => ({
      ...r,
      targetComment: r.targetType === TargetType.COMMENT ? commentMap.get(r.targetId) ?? null : null,
    }));

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Reports queue fetched successfully.",
      data: enriched,
    });
  })
);

router.patch(
  "/:id/resolve",
  checkAuth({ requiredPermissions: ["comment:moderate"] }),
  validateRequest(resolveReportSchema),
  catchAsync(async (req: Request, res: Response) => {
    const reportId = req.params.id as string;
    const updated = await prisma.report.update({
      where: { id: reportId },
      data: {
        status: req.body.status as ReportStatus,
        assignedModeratorId: req.user!.userId,
        resolutionNote: req.body.resolutionNote ?? null,
      },
    });

    if (req.body.commentAction && updated.targetType === TargetType.COMMENT) {
      const nextCommentStatus =
        req.body.commentAction === "HIDE"
          ? CommentStatus.HIDDEN
          : req.body.commentAction === "REMOVE"
            ? CommentStatus.REMOVED
            : CommentStatus.VISIBLE;

      const updatedComment = await prisma.comment.update({
        where: { id: updated.targetId },
        data: { status: nextCommentStatus },
        select: { id: true, articleId: true },
      });
      sseHub.emitArticle(updatedComment.articleId, "comment_updated", {
        articleId: updatedComment.articleId,
        commentId: updatedComment.id,
      });
    }

    if (req.body.warnUserId) {
      await prisma.user.update({
        where: { id: req.body.warnUserId },
        data: { warningCount: { increment: 1 } },
      });
      const warnNotif = await prisma.notification.create({
        data: {
          userId: req.body.warnUserId,
          type: NotificationType.MODERATION_ACTION,
          message: `Moderation warning: ${req.body.resolutionNote || "Please review our comment policy."}`,
        },
      });
      sseHub.emitUser(req.body.warnUserId, "notification_created", warnNotif);
    }

    if (req.body.suspendUserId) {
      const suspendedUntil = req.body.permanentSuspend
        ? null
        : new Date(Date.now() + (req.body.suspendDays ?? 7) * 24 * 60 * 60 * 1000);

      await prisma.$transaction([
        prisma.user.update({
          where: { id: req.body.suspendUserId },
          data: { status: UserStatus.SUSPENDED, suspendedUntil },
        }),
        prisma.userSession.updateMany({
          where: { userId: req.body.suspendUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
      ]);
    }

    await auditLog({
      actorId: req.user!.userId,
      action: `REPORT_${req.body.status}`,
      objectType: "Report",
      objectId: reportId,
      reason: req.body.resolutionNote,
      ipAddress: req.ip,
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Report updated successfully.",
      data: updated,
    });
  })
);

router.post(
  "/:id/appeal",
  checkAuth(),
  validateRequest(appealSchema),
  catchAsync(async (req: Request, res: Response) => {
    const report = await prisma.report.findUnique({ where: { id: req.params.id as string } });
    if (!report) throw new AppError(status.NOT_FOUND, "Report not found.");

    const updated = await prisma.report.update({
      where: { id: report.id },
      data: { status: ReportStatus.APPEALED, appealNote: req.body.appealNote },
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Appeal submitted for moderation review.",
      data: updated,
    });
  })
);

export const reportRoutes = router;
