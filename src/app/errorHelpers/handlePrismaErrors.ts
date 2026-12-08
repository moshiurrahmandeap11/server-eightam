import status from "http-status";
import { Prisma } from "../../generated/prisma";
import { IErrorSources, IGenericErrorResponse } from "../interfaces/error.interface";

export const handlePrismaClientKnownError = (
  err: Prisma.PrismaClientKnownRequestError
): IGenericErrorResponse => {
  let statusCode: number = status.BAD_REQUEST;
  let message = "Database Error";
  let errorSources: IErrorSources[] = [{ path: "", message: err.message }];

  if (err.code === "P2002") {
    statusCode = status.CONFLICT;
    const target = (err.meta?.target as string[])?.join(", ") || "field";
    message = `Duplicate value for unique ${target}`;
    errorSources = [{ path: target, message }];
  } else if (err.code === "P2025") {
    statusCode = status.NOT_FOUND;
    message = "Record not found";
    errorSources = [{ path: "", message: (err.meta?.cause as string) || "Record not found" }];
  } else if (err.code === "P2003") {
    statusCode = status.BAD_REQUEST;
    message = "Foreign key constraint failed";
    errorSources = [{ path: "", message: "Invalid reference ID" }];
  }

  return { statusCode, message, errorSources };
};
