import { Request, Response } from "express";
import status from "http-status";
import { ArticleStatus, Locale } from "../../../generated/prisma";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { articleService } from "./article.service";

export const articleController = {
  translateContent: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.translateContent(req.body);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Content translated successfully.",
      data: result,
    });
  }),

  createDraft: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.createDraft(req.user!, req.body, req.ip);
    sendResponse(res, {
      httpStatusCode: status.CREATED,
      success: true,
      message: "Article draft created successfully.",
      data: result,
    });
  }),

  updateArticle: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.updateArticle(
      req.params.id as string,
      req.user!,
      req.body,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article updated successfully.",
      data: result,
    });
  }),

  submitForReview: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.submitForReview(
      req.params.id as string,
      req.user!,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article submitted for editorial review.",
      data: result,
    });
  }),

  getMyArticles: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.getMyArticles(req.user!.userId);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Contributor articles fetched successfully.",
      data: result,
    });
  }),

  getEditorialQueue: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.getEditorialQueue(req.user!, {
      status: req.query.status as ArticleStatus | undefined,
      categoryId: req.query.categoryId as string | undefined,
      search: req.query.search as string | undefined,
      page: Number(req.query.page || 1),
      limit: Number(req.query.limit || 20),
    });
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Editorial queue fetched successfully.",
      data: result.items,
      meta: result.meta,
    });
  }),

  getPreview: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.getPreview(req.params.id as string, req.user!);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article preview fetched successfully.",
      data: result,
    });
  }),

  assignEditor: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.assignEditor(
      req.params.id as string,
      req.body.assignedEditorId,
      req.user!,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Editor assigned successfully.",
      data: result,
    });
  }),

  addInternalNote: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.addInternalNote(
      req.params.id as string,
      req.user!,
      req.body.note
    );
    sendResponse(res, {
      httpStatusCode: status.CREATED,
      success: true,
      message: "Internal note added.",
      data: result,
    });
  }),

  getInternalNotes: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.getInternalNotes(req.params.id as string);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Internal notes fetched.",
      data: result,
    });
  }),

  reviewArticle: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.reviewArticle(
      req.params.id as string,
      req.user!,
      req.body.decision,
      req.body.feedbackNote,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Editorial review recorded.",
      data: result,
    });
  }),

  approveArticle: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.approveArticle(
      req.params.id as string,
      req.user!,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article approved.",
      data: result,
    });
  }),

  scheduleArticle: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.scheduleArticle(
      req.params.id as string,
      req.user!,
      req.body.scheduledAt,
      req.body.scheduledUnpublishAt,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article scheduled successfully.",
      data: result,
    });
  }),

  publishArticle: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.publishArticle(
      req.params.id as string,
      req.user!,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article published successfully.",
      data: result,
    });
  }),

  unpublishArticle: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.unpublishOrArchive(
      req.params.id as string,
      "DRAFT",
      req.user!,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article unpublished to draft.",
      data: result,
    });
  }),

  archiveArticle: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.unpublishOrArchive(
      req.params.id as string,
      "ARCHIVED",
      req.user!,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article archived.",
      data: result,
    });
  }),

  deleteArticle: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.deleteArticle(
      req.params.id as string,
      req.user!,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article deleted successfully.",
      data: result,
    });
  }),

  publishCorrection: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.publishCorrection(
      req.params.id as string,
      req.user!,
      req.body,
      req.ip
    );
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Correction published and version recorded.",
      data: result,
    });
  }),

  getVersions: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.getVersions(req.params.id as string);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article version history fetched.",
      data: result,
    });
  }),

  searchPublic: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.searchPublic({
      q: req.query.q as string | undefined,
      categorySlug: req.query.category as string | undefined,
      tagSlug: req.query.tag as string | undefined,
      locale: req.query.locale as Locale | undefined,
      dateFrom: req.query.dateFrom as string | undefined,
      dateTo: req.query.dateTo as string | undefined,
      isPhotoStory: req.query.isPhotoStory as string | undefined,
      sort: req.query.sort as string | undefined,
      page: Number(req.query.page || 1),
      limit: Number(req.query.limit || 12),
    });
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Published articles fetched successfully.",
      data: result.items,
      meta: result.meta,
    });
  }),

  getPublicBySlug: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.getPublicBySlug(req.params.slug as string, {
      userId: req.user?.userId,
      ip: req.ip,
      headers: req.headers,
    });
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Article fetched successfully.",
      data: result,
    });
  }),

  getPublicAuthorPortfolio: catchAsync(async (req: Request, res: Response) => {
    const result = await articleService.getPublicAuthorPortfolio(req.params.userId as string);
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Author portfolio fetched successfully.",
      data: result,
    });
  }),

  listEditorialStaff: catchAsync(async (_req: Request, res: Response) => {
    const result = await articleService.listEditorialStaff();
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Editorial staff fetched successfully.",
      data: result,
    });
  }),

  listContributors: catchAsync(async (_req: Request, res: Response) => {
    const result = await articleService.listContributors();
    sendResponse(res, {
      httpStatusCode: status.OK,
      success: true,
      message: "Contributors fetched successfully.",
      data: result,
    });
  }),
};
