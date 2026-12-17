import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { getCsrfCookieName, isValidCsrfToken } from "../utils/auth-cookies.js";

function requestOriginIsTrusted(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return new URL(originHeader).origin === new URL(env.CLIENT_ORIGIN).origin;
  } catch {
    return false;
  }
}

export const requireTrustedOrigin: RequestHandler = (request, response, next) => {
  if (!requestOriginIsTrusted(request.get("origin"))) {
    response.status(403).json({ error: { code: "CSRF_REJECTED", message: "Request origin is not allowed" } });
    return;
  }
  next();
};

export const requireCsrfToken: RequestHandler = (request, response, next) => {
  if (!requestOriginIsTrusted(request.get("origin"))) {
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
