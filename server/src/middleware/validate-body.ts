import type { RequestHandler } from "express";
import type { z } from "zod";
import { HttpError } from "../utils/http-error.js";

export function validateBody<T>(schema: z.ZodType<T>): RequestHandler {
  return (request, _response, next) => {
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      next(new HttpError(400, "VALIDATION_ERROR", "Request body is invalid"));
      return;
    }
    request.body = parsed.data;
    next();
  };
}
