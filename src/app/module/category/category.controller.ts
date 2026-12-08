import { Request, Response } from "express";
import status from "http-status";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { categoryService } from "./category.service";

export const categoryController = {
  listPublic: catchAsync(async (req: Request, res: Response) => {
    const includeEmpty = req.query.includeEmpty === "true";
    const result = await categoryService.listPublic(includeEmpty);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Categories fetched successfully.",
      data: result,
    });
  }),

  listAllAdmin: catchAsync(async (_req: Request, res: Response) => {
    const result = await categoryService.listAllAdmin();
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "All categories fetched successfully.",
      data: result,
    });
  }),

  getBySlugPublic: catchAsync(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Math.min(Number(req.query.limit || 12), 50);
    const result = await categoryService.getBySlugPublic(req.params.slug as string, page, limit);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Category page fetched successfully.",
      data: result,
    });
  }),

  create: catchAsync(async (req: Request, res: Response) => {
    const result = await categoryService.create(req.body, req.user!.userId, req.ip);
    sendResponse(res, {
      httpStatusCode: status.CREATED,
      success: true,
      message: "Category created successfully.",
      data: result,
    });
  }),

  update: catchAsync(async (req: Request, res: Response) => {
    const result = await categoryService.update(
      req.params.id as string,
      req.body,
      req.user!.userId,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Category updated successfully.",
      data: result,
    });
  }),

  reorder: catchAsync(async (req: Request, res: Response) => {
    const result = await categoryService.reorder(req.body.items, req.user!.userId);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Categories reordered successfully.",
      data: result,
    });
  }),

  deactivate: catchAsync(async (req: Request, res: Response) => {
    const result = await categoryService.deactivate(
      req.params.id as string,
      req.user!.userId,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Category deactivated successfully.",
      data: result,
    });
  }),
};
