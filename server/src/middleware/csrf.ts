import type { RequestHandler } from "express";
import { isTrustedClientOrigin } from "../config/trusted-origins.js";
import { getCsrfCookieName, isValidCsrfToken } from "../utils/auth-cookies.js";

export const requireTrustedOrigin: RequestHandler = (request, response, next) => {
  if (!isTrustedClientOrigin(request.get("origin"))) {
    response.status(403).json({ error: { code: "CSRF_REJECTED", message: "Request origin is not allowed" } });
    return;
  }
  next();
};

export const requireCsrfToken: RequestHandler = (request, response, next) => {
  if (!isTrustedClientOrigin(request.get("origin"))) {
    response.status(403).json({ error: { code: "CSRF_REJECTED", message: "Request origin is not allowed" } });
    return;
  }

  const csrfCookie = request.cookies?.[getCsrfCookieName()];
  const csrfHeader = request.get("x-csrf-token");
  if (!isValidCsrfToken(csrfCookie, csrfHeader)) {
    response.status(403).json({ error: { code: "CSRF_REJECTED", message: "CSRF token is missing or invalid" } });
    return;
  }
  next();
};
