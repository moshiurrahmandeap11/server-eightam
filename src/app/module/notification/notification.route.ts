import { Request, Response, Router } from "express";
import status from "http-status";
import { prisma } from "../../lib/prisma";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { checkAuth } from "../../middleware/checkAuth";

const router = Router();

router.get(
  "/",
  checkAuth(),
  catchAsync(async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.notification.count({ where: { userId, isRead: false } }),
    ]);

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Notifications fetched successfully.",
      data: { unreadCount, items },
    });
  })
);

router.patch(
  "/read-all",
  checkAuth(),
  catchAsync(async (req: Request, res: Response) => {
    await prisma.notification.updateMany({
      where: { userId: req.user!.userId, isRead: false },
      data: { isRead: true },
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "All notifications marked as read.",
    });
  })
);

router.patch(
  "/:id/read",
  checkAuth(),
  catchAsync(async (req: Request, res: Response) => {
    await prisma.notification.updateMany({
      where: { id: req.params.id as string, userId: req.user!.userId },
      data: { isRead: true },
    });

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Notification marked as read.",
    });
  })
);

export const notificationRoutes = router;
