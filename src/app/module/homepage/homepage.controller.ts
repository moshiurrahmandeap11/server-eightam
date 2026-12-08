import { Request, Response } from "express";
import status from "http-status";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { homepageService } from "./homepage.service";

export const homepageController = {
  getPublicHomepage: catchAsync(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Math.min(Number(req.query.limit || 10), 30);
    const result = await homepageService.getPublicHomepage(page, limit);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Homepage data fetched successfully.",
      data: result,
    });
  }),

  setModuleItems: catchAsync(async (req: Request, res: Response) => {
    const result = await homepageService.setModuleItems(
      req.body.moduleType,
      req.body.articleIds,
      req.body.categoryId,
      req.user!.userId,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Homepage module updated successfully.",
      data: result,
    });
  }),

  toggleBreakingNews: catchAsync(async (req: Request, res: Response) => {
    const result = await homepageService.toggleBreakingNews(
      req.body.isActive,
      req.body.articleId,
      req.user!.userId,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Breaking news banner updated.",
      data: result,
    });
  }),

  removeModuleItem: catchAsync(async (req: Request, res: Response) => {
    const result = await homepageService.removeModuleItem(
      req.params.id as string,
      req.user!.userId
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Story removed from homepage module.",
      data: result,
    });
  }),
};
