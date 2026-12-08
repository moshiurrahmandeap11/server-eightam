import { ErrorRequestHandler } from "express";
import status from "http-status";
import { ZodError } from "zod";
import multer from "multer";
import { Prisma } from "../../generated/prisma";
import AppError from "../errorHelpers/AppError";
import { handleZodError } from "../errorHelpers/handleZodError";
import { handlePrismaClientKnownError } from "../errorHelpers/handlePrismaErrors";
import { IErrorSources } from "../interfaces/error.interface";
import { env } from "../config/env";

export const globalErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let statusCode: number = status.INTERNAL_SERVER_ERROR;
  let message = "Something went wrong!";
  let errorSources: IErrorSources[] = [{ path: "", message: "Something went wrong!" }];

  if (err instanceof ZodError) {
    const simplified = handleZodError(err);
    statusCode = simplified.statusCode;
    message = simplified.message;
    errorSources = simplified.errorSources;
  } else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const simplified = handlePrismaClientKnownError(err);
    statusCode = simplified.statusCode;
    message = simplified.message;
    errorSources = simplified.errorSources;
  } else if (err instanceof multer.MulterError) {
    statusCode = status.BAD_REQUEST;
    message = err.message;
    errorSources = [{ path: "file", message: err.message }];
  } else if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    errorSources = [{ path: "", message: err.message }];
  } else if (err instanceof Error) {
    message = err.message;
    errorSources = [{ path: "", message: err.message }];
  }

  res.status(statusCode).json({
    success: false,
    message,
    errorSources,
    ...(env.NODE_ENV === "development" ? { stack: err?.stack } : {}),
  });
};
