import type { ErrorRequestHandler } from "express";
import { HttpError } from "../utils/http-error.js";

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  const statusCode = error instanceof HttpError
    ? error.statusCode
    : typeof error === "object" && error !== null && "status" in error && Number.isInteger(error.status)
      ? Number(error.status)
      : 500;
  const message = error instanceof HttpError
    ? error.message
    : statusCode === 400
      ? "Malformed request body"
      : "Internal server error";

  response.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
    error: {
      code: error instanceof HttpError ? error.code : statusCode === 400 ? "INVALID_REQUEST" : "INTERNAL_ERROR",
      // HttpError messages are deliberately authored as safe public messages;
      // unexpected errors remain generic in every environment.
      message: error instanceof HttpError
        ? error.message
        : process.env.NODE_ENV === "production" && statusCode >= 500
          ? "Internal server error"
          : message,
    },
  });
};
