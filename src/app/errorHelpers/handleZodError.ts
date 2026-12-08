import { ZodError } from "zod";
import status from "http-status";
import { IErrorSources, IGenericErrorResponse } from "../interfaces/error.interface";

export const handleZodError = (err: ZodError): IGenericErrorResponse => {
  const errorSources: IErrorSources[] = err.issues.map((issue) => ({
    path: String(issue.path[issue.path.length - 1] ?? "body"),
    message: issue.message,
  }));

  return {
    statusCode: status.BAD_REQUEST,
    message: "Validation Error",
    errorSources,
  };
};
