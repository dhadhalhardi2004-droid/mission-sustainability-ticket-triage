import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Response } from "express";
import { env } from "../config/env.js";
import { signAccessToken } from "./jwt.js";

const accessCookieName = env.NODE_ENV === "production" ? "__Host-access_token" : "access_token";
const csrfCookieName = env.NODE_ENV === "production" ? "__Host-csrf_token" : "csrf_token";
const secure = env.NODE_ENV === "production";
const sameSite = env.COOKIE_SAME_SITE;
const cookiePath = "/";
const cookieMaxAge = env.JWT_ACCESS_TOKEN_TTL_SECONDS * 1000;

function csrfTokenSignature(token: string): string {
  return createHmac("sha256", env.JWT_SECRET).update(token).digest("base64url");
}

export function createCsrfToken(): string {
  const nonce = randomBytes(32).toString("base64url");
  return `${nonce}.${csrfTokenSignature(nonce)}`;
}

export function isValidCsrfToken(cookieToken: unknown, headerToken: unknown): boolean {
  if (typeof cookieToken !== "string" || typeof headerToken !== "string") return false;
  const [nonce, signature, extra] = cookieToken.split(".");
  if (!nonce || !signature || extra !== undefined || cookieToken !== headerToken) return false;

  const expectedSignature = Buffer.from(csrfTokenSignature(nonce));
  const suppliedSignature = Buffer.from(signature);
  return expectedSignature.length === suppliedSignature.length
    && timingSafeEqual(expectedSignature, suppliedSignature);
}

export function getAccessCookieName(): string {
  return accessCookieName;
}

export function getCsrfCookieName(): string {
  return csrfCookieName;
}

export function setAuthCookies(response: Response, userId: string): string {
  const accessToken = signAccessToken(userId);
  const csrfToken = createCsrfToken();

  response.cookie(accessCookieName, accessToken, {
    httpOnly: true,
    secure,
    sameSite,
    path: cookiePath,
    maxAge: cookieMaxAge,
  });
  response.cookie(csrfCookieName, csrfToken, {
    httpOnly: false,
    secure,
    sameSite,
    path: cookiePath,
    maxAge: cookieMaxAge,
  });

  return csrfToken;
}

export function clearAuthCookies(response: Response): void {
  response.clearCookie(accessCookieName, { httpOnly: true, secure, sameSite, path: cookiePath });
  response.clearCookie(csrfCookieName, { httpOnly: false, secure, sameSite, path: cookiePath });
}
