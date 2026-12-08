import { Request, Response } from "express";
import status from "http-status";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import AppError from "../../errorHelpers/AppError";
import { uploadService } from "./upload.service";

export const uploadController = {
  uploadImage: catchAsync(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new AppError(status.BAD_REQUEST, "Image file is required.");
    }

    const media = await uploadService.uploadImage(
      req.file,
      req.user!.userId,
      req.body,
      req.ip
    );

    sendResponse(res, {
      httpStatusCode: status.CREATED,
      success: true,
      message: "Image uploaded to Cloudinary successfully.",
      data: media,
    });
  }),

  uploadAvatar: catchAsync(async (req: Request, res: Response) => {
    if (!req.file) {
      throw new AppError(status.BAD_REQUEST, "Avatar image file is required.");
    }

    const media = await uploadService.uploadImage(
      req.file,
      req.user!.userId,
      { folder: "eightam/avatars", altTextEn: `${req.user!.displayName} portrait` },
      req.ip
    );

    sendResponse(res, {
      httpStatusCode: status.CREATED,
      success: true,
      message: "Portrait uploaded successfully.",
      data: { url: media.url },
    });
  }),

  listMedia: catchAsync(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Math.min(Number(req.query.limit || 20), 50);
    const search = typeof req.query.q === "string" ? req.query.q.trim() : undefined;
    const result = await uploadService.listMedia(page, limit, search);

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Media library fetched successfully.",
      data: result.items,
      meta: result.meta,
    });
  }),

  updateMedia: catchAsync(async (req: Request, res: Response) => {
    const updated = await uploadService.updateMedia(
      req.params.id as string,
      req.body,
      req.user!.userId,
      req.ip
    );

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Media metadata updated successfully.",
      data: updated,
    });
  }),

  deleteMedia: catchAsync(async (req: Request, res: Response) => {
    const result = await uploadService.deleteMedia(
      req.params.id as string,
      req.user!.userId,
      req.ip
    );

    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Media deleted successfully.",
      data: result,
    });
  }),
};
