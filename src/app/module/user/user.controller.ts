import { Request, Response } from "express";
import status from "http-status";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { userService } from "./user.service";

export const userController = {
  listUsers: catchAsync(async (req: Request, res: Response) => {
    const page = Number(req.query.page || 1);
    const limit = Math.min(Number(req.query.limit || 20), 50);
    const search = req.query.search as string | undefined;

    const result = await userService.listUsers(page, limit, search);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Users fetched successfully.",
      data: result.items,
      meta: result.meta,
    });
  }),

  assignRole: catchAsync(async (req: Request, res: Response) => {
    const result = await userService.assignRole(
      req.params.id as string,
      req.body.roleName,
      req.body.scopedCategoryId,
      req.user!.userId,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Role assigned successfully.",
      data: result,
    });
  }),

  removeRole: catchAsync(async (req: Request, res: Response) => {
    const result = await userService.removeRole(
      req.params.id as string,
      req.body.roleName,
      req.body.scopedCategoryId,
      req.user!.userId,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Role removed successfully.",
      data: result,
    });
  }),

  updateStatus: catchAsync(async (req: Request, res: Response) => {
    const result = await userService.updateStatus(
      req.params.id as string,
      req.body.status,
      req.body.reason,
      req.user!.userId,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "User status updated successfully.",
      data: result,
    });
  }),

  verifyContributor: catchAsync(async (req: Request, res: Response) => {
    const result = await userService.verifyContributor(
      req.params.id as string,
      req.body.isVerifiedContributor,
      req.user!.userId,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Contributor verification updated successfully.",
      data: result,
    });
  }),
};
